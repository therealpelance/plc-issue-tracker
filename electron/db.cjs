const { randomUUID } = require("node:crypto")
const { DatabaseSync } = require("node:sqlite")
const { accountName } = require("./user.cjs")

const LIMITS = {
  projectName: 80,
  optionName: 80,
  issueName: 140,
  fullName: 120,
  description: 10000,
  rung: 32,
  projects: 200,
  folders: 100,
  optionsPerProject: 300,
  types: 100,
  issuesPerProject: 5000,
}

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/

const BUILTIN_TYPES = [
  { id: "type-bug", name: "Bug" },
  { id: "type-feature", name: "New feature" },
  { id: "type-change", name: "Change" },
]

const ARCHIVE_FOLDER_ID = "folder-archive"
const ARCHIVE_FOLDER_NAME = "Archived Projects"

class AppError extends Error {
  constructor(message) {
    super(message)
    this.name = "AppError"
  }
}

let database = null
let dataFilePath = ""

function journalMode(db) {
  const row = db.prepare("PRAGMA journal_mode = DELETE").get()
  if (!row || typeof row !== "object") return ""
  if (typeof row.journal_mode === "string") return row.journal_mode
  const value = Object.values(row)[0]
  return typeof value === "string" ? value : ""
}

function openDatabase(file, { readOnly = false } = {}) {
  if (readOnly) {
    const [major, minor] = process.versions.node.split(".").map(Number)
    if (major < 22 || (major === 22 && minor < 12)) {
      throw new AppError("Read-only IssueHub access requires Node.js 22.12 or newer.")
    }
  }
  const next = new DatabaseSync(file, { readOnly })
  try {
    next.exec("PRAGMA foreign_keys = ON")
    next.exec("PRAGMA busy_timeout = 10000")
    if (!readOnly && file !== ":memory:") {
      // Rollback journal mode can live on a shared network folder. WAL mode
      // cannot: it depends on local shared memory.
      const mode = journalMode(next)
      if (mode !== "delete") {
        throw new AppError(
          "Could not open that database for shared use. Close anything else using the file and try again."
        )
      }
      next.exec("PRAGMA synchronous = FULL")
    }
    if (file !== ":memory:") next.exec("PRAGMA temp_store = MEMORY")
    // Listing must not create or upgrade the schema, change journal mode, or seed records.
    if (!readOnly) migrate(next)
  } catch (error) {
    try {
      next.close()
    } catch {
      // The handle may already be closed.
    }
    throw error
  }
  if (database) {
    try {
      database.close()
    } catch {
      // The previous file is already closed.
    }
  }
  database = next
  dataFilePath = file
  if (!readOnly) {
    seedTypes()
    seedArchiveFolder()
  }
  return next
}

function closeDatabase() {
  if (!database) return
  database.close()
  database = null
}

function getDataFilePath() {
  return dataFilePath
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS programs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT NOT NULL,
      UNIQUE (project_id, name)
    );

    CREATE TABLE IF NOT EXISTS routines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      program_id TEXT REFERENCES programs(id) ON DELETE RESTRICT,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT NOT NULL,
      UNIQUE (project_id, program_id, name)
    );

    CREATE TABLE IF NOT EXISTS issue_types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      is_builtin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS issues (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE RESTRICT,
      routine_id TEXT REFERENCES routines(id) ON DELETE RESTRICT,
      rung TEXT NOT NULL DEFAULT '',
      type_id TEXT NOT NULL REFERENCES issue_types(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      kind TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      full_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS time_sessions (
      id TEXT PRIMARY KEY,
      issue_id TEXT,
      project_id TEXT,
      issue_name TEXT NOT NULL,
      project_name TEXT NOT NULL,
      username TEXT NOT NULL COLLATE NOCASE,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      seconds INTEGER
    );

    CREATE INDEX IF NOT EXISTS issues_project_idx ON issues (project_id, updated_at);
    CREATE INDEX IF NOT EXISTS programs_project_idx ON programs (project_id);
    CREATE INDEX IF NOT EXISTS routines_project_idx ON routines (project_id);
    CREATE INDEX IF NOT EXISTS time_sessions_issue_idx ON time_sessions (issue_id);
    CREATE INDEX IF NOT EXISTS time_sessions_project_idx ON time_sessions (project_id);
    CREATE INDEX IF NOT EXISTS time_sessions_user_idx ON time_sessions (username);
    CREATE UNIQUE INDEX IF NOT EXISTS time_sessions_one_running_idx
      ON time_sessions (username) WHERE ended_at IS NULL;
  `)
  ensureColumn(db, "issues", "claimed_by", "TEXT")
  ensureColumn(db, "issues", "resolved_by", "TEXT")
  ensureColumn(db, "issues", "resolved_at", "TEXT")
  ensureColumn(db, "issues", "priority", "TEXT NOT NULL DEFAULT 'medium'")
  ensureColumn(db, "issues", "due_date", "TEXT")
  ensureColumn(db, "projects", "folder_id", "TEXT")
  ensureColumn(db, "projects", "acd_path", "TEXT")
  ensureColumn(db, "folders", "kind", "TEXT NOT NULL DEFAULT 'user'")
  migrateRoutinePrograms(db)
  backfillResolvedAt(db)
}

function backfillResolvedAt(db) {
  const pending = db
    .prepare(
      `SELECT COUNT(*) AS n FROM issues
       WHERE status = 'resolved' AND (resolved_at IS NULL OR resolved_at = '')`
    )
    .get()
  if (!pending || Number(pending.n) === 0) return
  // Older rows have no resolve time. The last update is the closest date still stored.
  db.exec(
    `UPDATE issues SET resolved_at = updated_at
     WHERE status = 'resolved' AND (resolved_at IS NULL OR resolved_at = '')`
  )
}

function migrateRoutinePrograms(db) {
  const columns = db.prepare("PRAGMA table_info(routines)").all()
  if (!columns.some((row) => row.name === "program_id")) {
    db.exec("PRAGMA foreign_keys = OFF")
    db.exec("BEGIN")
    try {
      db.exec(`
        CREATE TABLE routines_next (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          program_id TEXT REFERENCES programs(id) ON DELETE RESTRICT,
          name TEXT NOT NULL COLLATE NOCASE,
          created_at TEXT NOT NULL,
          UNIQUE (project_id, program_id, name)
        );
        INSERT INTO routines_next (id, project_id, program_id, name, created_at)
          SELECT id, project_id, NULL, name, created_at FROM routines;
        DROP TABLE routines;
        ALTER TABLE routines_next RENAME TO routines;
        CREATE INDEX routines_project_idx ON routines (project_id);
      `)
      db.exec("COMMIT")
    } catch (error) {
      try {
        db.exec("ROLLBACK")
      } catch {
        // The transaction may already be closed.
      }
      throw error
    } finally {
      db.exec("PRAGMA foreign_keys = ON")
    }
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS routines_unassigned_name_idx
      ON routines (project_id, name) WHERE program_id IS NULL
  `)
}

function ensureColumn(db, table, column, definition) {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all()
  if (rows.some((row) => row.name === column)) return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}

function cleanActor(value) {
  if (typeof value !== "string") {
    throw new AppError("Could not read the logged-in user.")
  }
  const name = accountName(value.replace(/[\u0000-\u001F\u007F]/g, ""))
  if (!name || name.length > 80) {
    throw new AppError("Could not read the logged-in user.")
  }
  return name
}

function resolvedByFor(previousStatus, nextStatus, previousResolvedBy, actor) {
  if (nextStatus !== "resolved") return null
  if (previousStatus === "resolved" && previousResolvedBy) {
    return cleanActor(previousResolvedBy)
  }
  return cleanActor(actor)
}

function resolvedAtFor(previousStatus, nextStatus, previousResolvedAt, now) {
  if (nextStatus !== "resolved") return null
  if (previousStatus === "resolved" && previousResolvedAt) return previousResolvedAt
  return now
}

function seedArchiveFolder() {
  const db = requireDb()
  const named = db
    .prepare(
      `SELECT id, name, kind FROM folders
       WHERE kind = 'archive' OR id = ? OR name = ? COLLATE NOCASE`
    )
    .all(ARCHIVE_FOLDER_ID, ARCHIVE_FOLDER_NAME)
  const existing =
    named.find((row) => row.kind === "archive") ??
    named.find((row) => row.id === ARCHIVE_FOLDER_ID) ??
    named[0]
  if (existing) {
    if (existing.kind === "archive" && existing.name === ARCHIVE_FOLDER_NAME) return
    db.prepare("UPDATE folders SET kind = 'archive', name = ? WHERE id = ?").run(
      ARCHIVE_FOLDER_NAME,
      existing.id
    )
    return
  }
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO folders (id, name, kind, created_at, updated_at)
     VALUES (?, ?, 'archive', ?, ?)`
  ).run(ARCHIVE_FOLDER_ID, ARCHIVE_FOLDER_NAME, now, now)
}

function seedTypes() {
  const now = new Date().toISOString()
  const insert = database.prepare(
    `INSERT OR IGNORE INTO issue_types (id, name, is_builtin, created_at)
     VALUES (?, ?, 1, ?)`
  )
  withTransaction(() => {
    for (const type of BUILTIN_TYPES) {
      insert.run(type.id, type.name, now)
    }
  })
}

function withTransaction(fn) {
  database.exec("BEGIN")
  try {
    const value = fn()
    database.exec("COMMIT")
    return value
  } catch (error) {
    try {
      database.exec("ROLLBACK")
    } catch {
      // The transaction may already be closed.
    }
    throw error
  }
}

function requireDb() {
  if (!database) throw new AppError("The database is not open. Choose the database file in Database settings.")
  return database
}

function cleanName(value, label, max) {
  if (typeof value !== "string") throw new AppError(`${label} is required.`)
  const name = value.replace(/[\u0000-\u001F\u007F]/g, "").trim()
  if (!name) throw new AppError(`${label} is required.`)
  if (name.length > max) {
    throw new AppError(`${label} must be ${max} characters or fewer.`)
  }
  return name
}

function cleanText(value, label, max, multiline) {
  if (value === undefined || value === null) return ""
  if (typeof value !== "string") throw new AppError(`${label} is not valid.`)
  let text = value.replace(/\u0000/g, "")
  if (!multiline) text = text.replace(/[\r\n]/g, " ")
  text = text.trim()
  if (text.length > max) {
    throw new AppError(`${label} must be ${max} characters or fewer.`)
  }
  return text
}

function requireId(value, label) {
  if (typeof value !== "string" || !ID_RE.test(value)) {
    throw new AppError(`${label} is required.`)
  }
  return value
}

function optionalId(value) {
  if (value === undefined || value === null || value === "" || value === "none") {
    return null
  }
  if (typeof value !== "string" || !ID_RE.test(value)) {
    throw new AppError("That selection is not valid.")
  }
  return value
}

function cleanStatus(value) {
  if (value === undefined || value === null || value === "") return "open"
  if (value === "open" || value === "resolved") return value
  throw new AppError("Status must be open or resolved.")
}

function cleanPriority(value) {
  if (value === undefined || value === null || value === "") return "medium"
  const name = String(value).trim().toLowerCase()
  if (!["low", "medium", "high", "critical"].includes(name)) {
    throw new AppError("Priority must be Low, Medium, High, or Critical.")
  }
  return name
}

function cleanDueDate(value) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null
  }
  const text = String(value).trim()
  const us = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  let year
  let month
  let day
  if (us) {
    month = Number(us[1])
    day = Number(us[2])
    year = Number(us[3])
  } else if (iso) {
    year = Number(iso[1])
    month = Number(iso[2])
    day = Number(iso[3])
  } else {
    throw new AppError("Enter the due date as MM/DD/YYYY.")
  }
  if (year < 1900 || year > 9999) {
    throw new AppError("Enter the due date as MM/DD/YYYY.")
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new AppError("That due date is not a real date.")
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

function mapUnique(error, message) {
  if (
    error &&
    error.code === "ERR_SQLITE_ERROR" &&
    String(error.message).includes("UNIQUE")
  ) {
    return new AppError(message)
  }
  return error
}

function countOf(sql, ...params) {
  const row = requireDb().prepare(sql).get(...params)
  return row ? Number(row.n) : 0
}

function assertProject(id) {
  const row = requireDb().prepare("SELECT id FROM projects WHERE id = ?").get(id)
  if (!row) throw new AppError("That project was not found.")
}

function calendarDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Indianapolis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)
  const part = (type) => parts.find((item) => item.type === type)?.value ?? ""
  return `${part("year")}-${part("month")}-${part("day")}`
}

function mapProject(row) {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    issueCount: Number(row.issue_count),
    openIssueCount: Number(row.open_issue_count),
    overdueCount: Number(row.overdue_count ?? 0),
    dueTodayCount: Number(row.due_today_count ?? 0),
    folderId: row.folder_id ?? null,
    acdPath: row.acd_path ?? "",
  }
}

function listProjects() {
  const today = calendarDay()
  const rows = requireDb()
    .prepare(
      `SELECT
         p.id,
         p.name,
         p.created_at,
         p.updated_at,
         p.folder_id,
         p.acd_path,
         (SELECT COUNT(*) FROM issues i WHERE i.project_id = p.id) AS issue_count,
         (SELECT COUNT(*) FROM issues i WHERE i.project_id = p.id AND i.status = 'open') AS open_issue_count,
         (SELECT COUNT(*) FROM issues i WHERE i.project_id = p.id AND i.status = 'open' AND i.due_date IS NOT NULL AND i.due_date < ?) AS overdue_count,
         (SELECT COUNT(*) FROM issues i WHERE i.project_id = p.id AND i.status = 'open' AND i.due_date = ?) AS due_today_count
       FROM projects p
       ORDER BY p.name COLLATE NOCASE`
    )
    .all(today, today)
  return rows.map(mapProject)
}

function createProject(name) {
  name = cleanName(name, "Project name", LIMITS.projectName)
  if (countOf("SELECT COUNT(*) AS n FROM projects") >= LIMITS.projects) {
    throw new AppError("You already have 200 projects.")
  }
  const id = randomUUID()
  const now = new Date().toISOString()
  requireDb()
    .prepare(
      "INSERT INTO projects (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)"
    )
    .run(id, name, now, now)
  return listProjects().find((project) => project.id === id)
}

function renameProject(id, name) {
  id = requireId(id, "Project")
  name = cleanName(name, "Project name", LIMITS.projectName)
  assertProject(id)
  const now = new Date().toISOString()
  requireDb()
    .prepare("UPDATE projects SET name = ?, updated_at = ? WHERE id = ?")
    .run(name, now, id)
  return listProjects().find((project) => project.id === id)
}

function assertFolder(id) {
  const row = requireDb()
    .prepare("SELECT id, kind FROM folders WHERE id = ?")
    .get(id)
  if (!row) throw new AppError("That folder was not found.")
  return row
}

function assertUserFolder(id) {
  const row = assertFolder(id)
  if (row.kind === "archive") {
    throw new AppError("Archived Projects is permanent and can't be changed.")
  }
}

function mapFolder(row) {
  return {
    id: row.id,
    name: row.name,
    system: row.kind === "archive",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function listFolders() {
  const rows = requireDb()
    .prepare(
      `SELECT id, name, kind, created_at, updated_at
       FROM folders
       ORDER BY CASE WHEN kind = 'archive' THEN 1 ELSE 0 END, name COLLATE NOCASE`
    )
    .all()
  return rows.map(mapFolder)
}

function createFolder(name) {
  name = cleanName(name, "Folder name", LIMITS.projectName)
  if (countOf("SELECT COUNT(*) AS n FROM folders") >= LIMITS.folders) {
    throw new AppError("You already have 100 folders.")
  }
  const id = randomUUID()
  const now = new Date().toISOString()
  try {
    requireDb()
      .prepare(
        "INSERT INTO folders (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)"
      )
      .run(id, name, now, now)
  } catch (error) {
    throw mapUnique(error, "A folder with that name already exists.")
  }
  return listFolders().find((folder) => folder.id === id)
}

function renameFolder(id, name) {
  id = requireId(id, "Folder")
  name = cleanName(name, "Folder name", LIMITS.projectName)
  assertUserFolder(id)
  const now = new Date().toISOString()
  try {
    requireDb()
      .prepare("UPDATE folders SET name = ?, updated_at = ? WHERE id = ?")
      .run(name, now, id)
  } catch (error) {
    throw mapUnique(error, "A folder with that name already exists.")
  }
  return listFolders().find((folder) => folder.id === id)
}

function deleteFolder(id) {
  id = requireId(id, "Folder")
  assertUserFolder(id)
  const now = new Date().toISOString()
  withTransaction(() => {
    const db = requireDb()
    db.prepare(
      "UPDATE projects SET folder_id = NULL, updated_at = ? WHERE folder_id = ?"
    ).run(now, id)
    db.prepare("DELETE FROM folders WHERE id = ?").run(id)
  })
  return null
}

function moveProject(id, folderId) {
  id = requireId(id, "Project")
  assertProject(id)
  if (folderId === undefined || folderId === null || folderId === "" || folderId === "none") {
    folderId = null
  } else {
    folderId = requireId(folderId, "Folder")
    assertFolder(folderId)
  }
  const now = new Date().toISOString()
  requireDb()
    .prepare("UPDATE projects SET folder_id = ?, updated_at = ? WHERE id = ?")
    .run(folderId, now, id)
  return listProjects().find((project) => project.id === id)
}

function cleanAcdPath(value, required) {
  if (typeof value !== "string") {
    throw new AppError("Enter the path to an .ACD file.")
  }
  const file = value.trim()
  if (!file) {
    if (required) throw new AppError("Choose an .ACD file first.")
    return ""
  }
  if (file.length > 4096) throw new AppError("That path is too long.")
  if (/[\u0000-\u001F\u007F]/.test(file)) {
    throw new AppError("That path is not valid.")
  }
  if (!file.toLowerCase().endsWith(".acd")) {
    throw new AppError("Choose a Logix Designer .ACD file.")
  }
  return file
}

function setProjectAcd(id, acdPath) {
  id = requireId(id, "Project")
  assertProject(id)
  const file = cleanAcdPath(acdPath, false)
  const now = new Date().toISOString()
  requireDb()
    .prepare("UPDATE projects SET acd_path = ?, updated_at = ? WHERE id = ?")
    .run(file || null, now, id)
  return listProjects().find((project) => project.id === id)
}

function addImportedName(table, projectId, name, label) {
  const existing = requireDb()
    .prepare(
      `SELECT id FROM ${table} WHERE project_id = ? AND name = ? COLLATE NOCASE`
    )
    .get(projectId, name)
  if (existing) return false
  createNamed(table, projectId, name, label)
  return true
}

function importProjectNames(projectId, names) {
  projectId = requireId(projectId, "Project")
  assertProject(projectId)
  if (!names || typeof names !== "object") {
    throw new AppError("That Logix project did not return any names.")
  }
  const programs = uniqueImportedNames(names.programs)
  const routines = uniqueImportedRoutines(names.routines)
  let programsAdded = 0
  let routinesAdded = 0
  withTransaction(() => {
    for (const name of programs) {
      if (addImportedName("programs", projectId, name, "Program")) programsAdded += 1
    }
    for (const routine of routines) {
      let program = requireDb()
        .prepare(
          "SELECT id FROM programs WHERE project_id = ? AND name = ? COLLATE NOCASE"
        )
        .get(projectId, routine.program)
      if (!program) {
        program = { id: createProgram(projectId, routine.program).id }
        programsAdded += 1
      }
      if (addImportedRoutine(projectId, program.id, routine.name)) routinesAdded += 1
    }
  })
  return {
    programsAdded,
    routinesAdded,
    programsFound: programs.length,
    routinesFound: routines.length,
    project: listProjects().find((project) => project.id === projectId),
  }
}

function addImportedRoutine(projectId, programId, name) {
  const existing = requireDb()
    .prepare(
      `SELECT id FROM routines
       WHERE project_id = ? AND program_id = ? AND name = ? COLLATE NOCASE`
    )
    .get(projectId, programId, name)
  if (existing) return false
  createRoutine(projectId, programId, name)
  return true
}

function uniqueImportedRoutines(values) {
  if (values === undefined || values === null) return []
  if (!Array.isArray(values)) {
    throw new AppError("That Logix project did not return any names.")
  }
  const routines = []
  const seen = new Set()
  for (const value of values) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue
    const program = cleanImportedName(value.program)
    const name = cleanImportedName(value.name)
    if (!program || !name) continue
    const key = `${program.toLocaleLowerCase()}\0${name.toLocaleLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    routines.push({ program, name })
  }
  return routines
}

function cleanImportedName(value) {
  if (typeof value !== "string") return ""
  const name = value.replace(/[\u0000-\u001F\u007F]/g, "").trim()
  if (!name || name.length > LIMITS.optionName) return ""
  return name
}

function uniqueImportedNames(values) {
  if (values === undefined || values === null) return []
  if (!Array.isArray(values)) {
    throw new AppError("That Logix project did not return any names.")
  }
  const names = []
  const seen = new Set()
  for (const value of values) {
    const name = cleanImportedName(value)
    if (!name) continue
    const key = name.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

function deleteProject(id) {
  id = requireId(id, "Project")
  assertProject(id)
  withTransaction(() => {
    const db = requireDb()
    db.prepare("DELETE FROM issues WHERE project_id = ?").run(id)
    db.prepare("DELETE FROM routines WHERE project_id = ?").run(id)
    db.prepare("DELETE FROM programs WHERE project_id = ?").run(id)
    db.prepare("DELETE FROM projects WHERE id = ?").run(id)
  })
  return null
}

function listNamed(table, projectId) {
  projectId = requireId(projectId, "Project")
  assertProject(projectId)
  const rows = requireDb()
    .prepare(
      `SELECT id, name FROM ${table} WHERE project_id = ? ORDER BY name COLLATE NOCASE`
    )
    .all(projectId)
  return rows.map((row) => ({ id: row.id, name: row.name, builtin: false }))
}

function createNamed(table, projectId, name, label) {
  projectId = requireId(projectId, "Project")
  assertProject(projectId)
  name = cleanName(name, label, LIMITS.optionName)
  const existing = countOf(
    `SELECT COUNT(*) AS n FROM ${table} WHERE project_id = ?`,
    projectId
  )
  if (existing >= LIMITS.optionsPerProject) {
    throw new AppError(`This project already has ${LIMITS.optionsPerProject} ${label.toLowerCase()}s.`)
  }
  const id = randomUUID()
  const now = new Date().toISOString()
  try {
    requireDb()
      .prepare(
        `INSERT INTO ${table} (id, project_id, name, created_at) VALUES (?, ?, ?, ?)`
      )
      .run(id, projectId, name, now)
  } catch (error) {
    throw mapUnique(error, `That ${label.toLowerCase()} is already on this project.`)
  }
  return { id, name, builtin: false }
}

function renameNamed(table, id, name, label) {
  id = requireId(id, label)
  name = cleanName(name, label, LIMITS.optionName)
  const row = requireDb()
    .prepare(`SELECT id FROM ${table} WHERE id = ?`)
    .get(id)
  if (!row) throw new AppError(`That ${label.toLowerCase()} was not found.`)
  try {
    requireDb().prepare(`UPDATE ${table} SET name = ? WHERE id = ?`).run(name, id)
  } catch (error) {
    throw mapUnique(error, `That ${label.toLowerCase()} is already on this project.`)
  }
  return { id, name, builtin: false }
}

function deleteNamed(table, column, id, label) {
  id = requireId(id, label)
  const row = requireDb()
    .prepare(`SELECT id FROM ${table} WHERE id = ?`)
    .get(id)
  if (!row) throw new AppError(`That ${label.toLowerCase()} was not found.`)
  const used = countOf(`SELECT COUNT(*) AS n FROM issues WHERE ${column} = ?`, id)
  if (used > 0) {
    const noun = used === 1 ? "issue still uses" : "issues still use"
    throw new AppError(
      `${used} ${noun} this ${label.toLowerCase()}. Change those issues first.`
    )
  }
  requireDb().prepare(`DELETE FROM ${table} WHERE id = ?`).run(id)
  return null
}

function listPrograms(projectId) {
  return listNamed("programs", projectId)
}

function createProgram(projectId, name) {
  return createNamed("programs", projectId, name, "Program")
}

function renameProgram(id, name) {
  return renameNamed("programs", id, name, "Program")
}

function deleteProgram(id) {
  id = requireId(id, "Program")
  const row = requireDb().prepare("SELECT id FROM programs WHERE id = ?").get(id)
  if (!row) throw new AppError("That program was not found.")
  const used = countOf("SELECT COUNT(*) AS n FROM issues WHERE program_id = ?", id)
  if (used > 0) {
    const noun = used === 1 ? "issue still uses" : "issues still use"
    throw new AppError(
      `${used} ${noun} this program. Change those issues first.`
    )
  }
  const owned = countOf("SELECT COUNT(*) AS n FROM routines WHERE program_id = ?", id)
  if (owned > 0) {
    const noun = owned === 1 ? "routine still belongs" : "routines still belong"
    throw new AppError(
      `${owned} ${noun} to this program. Delete or reassign them first.`
    )
  }
  requireDb().prepare("DELETE FROM programs WHERE id = ?").run(id)
  return null
}

function listRoutines(projectId) {
  projectId = requireId(projectId, "Project")
  assertProject(projectId)
  const rows = requireDb()
    .prepare(
      `SELECT r.id, r.name, r.program_id, p.name AS program_name
       FROM routines r
       LEFT JOIN programs p ON p.id = r.program_id
       WHERE r.project_id = ?
       ORDER BY CASE WHEN r.program_id IS NULL THEN 0 ELSE 1 END,
         p.name COLLATE NOCASE, r.name COLLATE NOCASE`
    )
    .all(projectId)
  return rows.map(mapRoutine)
}

function createRoutine(projectId, programId, name) {
  projectId = requireId(projectId, "Project")
  assertProject(projectId)
  programId = requireId(programId, "Program")
  assertBelongs("programs", programId, projectId, "program")
  name = cleanName(name, "Routine", LIMITS.optionName)
  const existing = countOf(
    "SELECT COUNT(*) AS n FROM routines WHERE project_id = ?",
    projectId
  )
  if (existing >= LIMITS.optionsPerProject) {
    throw new AppError(`This project already has ${LIMITS.optionsPerProject} routines.`)
  }
  const id = randomUUID()
  const now = new Date().toISOString()
  try {
    requireDb()
      .prepare(
        `INSERT INTO routines (id, project_id, program_id, name, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, projectId, programId, name, now)
  } catch (error) {
    throw mapUnique(error, "That routine is already in this program.")
  }
  return routineById(id)
}

function renameRoutine(id, name) {
  id = requireId(id, "Routine")
  name = cleanName(name, "Routine", LIMITS.optionName)
  const row = requireDb().prepare("SELECT id FROM routines WHERE id = ?").get(id)
  if (!row) throw new AppError("That routine was not found.")
  try {
    requireDb().prepare("UPDATE routines SET name = ? WHERE id = ?").run(name, id)
  } catch (error) {
    throw mapUnique(error, "That routine is already in this program.")
  }
  return routineById(id)
}

function assignRoutine(id, programId) {
  id = requireId(id, "Routine")
  programId = requireId(programId, "Program")
  const routine = requireDb()
    .prepare("SELECT id, project_id, program_id FROM routines WHERE id = ?")
    .get(id)
  if (!routine) throw new AppError("That routine was not found.")
  assertBelongs("programs", programId, routine.project_id, "program")
  if (routine.program_id === programId) return routineById(id)
  try {
    requireDb()
      .prepare("UPDATE routines SET program_id = ? WHERE id = ?")
      .run(programId, id)
  } catch (error) {
    throw mapUnique(error, "That routine is already in this program.")
  }
  return routineById(id)
}

function mapRoutine(row) {
  return {
    id: row.id,
    name: row.name,
    builtin: false,
    programId: row.program_id,
    programName: row.program_name ?? null,
  }
}

function routineById(id) {
  const row = requireDb()
    .prepare(
      `SELECT r.id, r.name, r.program_id, p.name AS program_name
       FROM routines r
       LEFT JOIN programs p ON p.id = r.program_id
       WHERE r.id = ?`
    )
    .get(id)
  if (!row) throw new AppError("That routine was not found.")
  return mapRoutine(row)
}

function deleteRoutine(id) {
  return deleteNamed("routines", "routine_id", id, "Routine")
}

function listTypes() {
  const rows = requireDb()
    .prepare(
      `SELECT id, name, is_builtin FROM issue_types
       ORDER BY CASE id
         WHEN 'type-bug' THEN 0
         WHEN 'type-feature' THEN 1
         WHEN 'type-change' THEN 2
         ELSE 3
       END, name COLLATE NOCASE`
    )
    .all()
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    builtin: row.is_builtin === 1,
  }))
}

function createType(name) {
  name = cleanName(name, "Type", LIMITS.optionName)
  if (countOf("SELECT COUNT(*) AS n FROM issue_types") >= LIMITS.types) {
    throw new AppError("You already have 100 issue types.")
  }
  const id = randomUUID()
  const now = new Date().toISOString()
  try {
    requireDb()
      .prepare(
        "INSERT INTO issue_types (id, name, is_builtin, created_at) VALUES (?, ?, 0, ?)"
      )
      .run(id, name, now)
  } catch (error) {
    throw mapUnique(error, "That type already exists.")
  }
  return { id, name, builtin: false }
}

function renameType(id, name) {
  id = requireId(id, "Type")
  name = cleanName(name, "Type", LIMITS.optionName)
  const row = requireDb()
    .prepare("SELECT id, is_builtin FROM issue_types WHERE id = ?")
    .get(id)
  if (!row) throw new AppError("That type was not found.")
  if (row.is_builtin === 1) {
    throw new AppError(
      "Bug, New feature, and Change stay as they are on every project."
    )
  }
  try {
    requireDb().prepare("UPDATE issue_types SET name = ? WHERE id = ?").run(name, id)
  } catch (error) {
    throw mapUnique(error, "That type already exists.")
  }
  return { id, name, builtin: false }
}

function deleteType(id) {
  id = requireId(id, "Type")
  const row = requireDb()
    .prepare("SELECT id, is_builtin FROM issue_types WHERE id = ?")
    .get(id)
  if (!row) throw new AppError("That type was not found.")
  if (row.is_builtin === 1) {
    throw new AppError(
      "Bug, New feature, and Change stay available on every project."
    )
  }
  const used = countOf("SELECT COUNT(*) AS n FROM issues WHERE type_id = ?", id)
  if (used > 0) {
    const noun = used === 1 ? "issue still uses" : "issues still use"
    throw new AppError(`${used} ${noun} this type. Change those issues first.`)
  }
  requireDb().prepare("DELETE FROM issue_types WHERE id = ?").run(id)
  return null
}

const ISSUE_SELECT = `
  SELECT
    i.id,
    i.project_id,
    i.name,
    i.description,
    i.program_id,
    i.routine_id,
    i.rung,
    i.type_id,
    i.status,
    i.claimed_by,
    i.resolved_by,
    i.priority,
    i.due_date,
    i.created_at,
    i.updated_at,
    p.name AS program_name,
    r.name AS routine_name,
    t.name AS type_name
  FROM issues i
  LEFT JOIN programs p ON p.id = i.program_id
  LEFT JOIN routines r ON r.id = i.routine_id
  LEFT JOIN issue_types t ON t.id = i.type_id
`

function mapIssue(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    description: row.description,
    programId: row.program_id,
    programName: row.program_name,
    routineId: row.routine_id,
    routineName: row.routine_name,
    rung: row.rung,
    typeId: row.type_id,
    typeName: row.type_name,
    status: row.status,
    claimedBy: row.claimed_by ?? null,
    resolvedBy: row.resolved_by ?? null,
    priority: row.priority ?? "medium",
    dueDate: row.due_date ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    timeTotalSeconds: 0,
    timeRunning: false,
    timeStartedAt: null,
    timeSessionSeconds: 0,
  }
}

function getIssue(id) {
  const row = requireDb().prepare(`${ISSUE_SELECT} WHERE i.id = ?`).get(id)
  if (!row) throw new AppError("That issue was not found.")
  return mapIssue(row)
}

function listIssues(projectId, actor) {
  projectId = requireId(projectId, "Project")
  assertProject(projectId)
  const rows = requireDb()
    .prepare(
      `${ISSUE_SELECT} WHERE i.project_id = ? ORDER BY i.updated_at DESC, i.name COLLATE NOCASE`
    )
    .all(projectId)
  return withIssueTime(rows.map(mapIssue), actor)
}

function listClaimedIssues(actor) {
  const name = cleanActor(actor)
  const rows = requireDb()
    .prepare(
      `${ISSUE_SELECT} WHERE i.claimed_by IS NOT NULL ORDER BY i.updated_at DESC, i.name COLLATE NOCASE`
    )
    .all()
  return withIssueTime(
    rows.map(mapIssue).filter((issue) => accountName(issue.claimedBy) === name),
    actor
  )
}

function timeTableReady() {
  const row = requireDb()
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'time_sessions'"
    )
    .get()
  return Boolean(row)
}

function withIssueTime(issues, actor) {
  const username = actor ? cleanActor(actor) : null
  const now = Date.now()
  if (!timeTableReady() || issues.length === 0) {
    return issues.map((issue) => ({
      ...issue,
      timeTotalSeconds: 0,
      timeRunning: false,
      timeStartedAt: null,
      timeSessionSeconds: 0,
    }))
  }
  const sessions = requireDb()
    .prepare(
      `SELECT issue_id, username, started_at, ended_at, seconds
       FROM time_sessions
       WHERE issue_id IS NOT NULL`
    )
    .all()
  const totals = new Map()
  const running = new Map()
  for (const session of sessions) {
    const elapsed = sessionSeconds(session, now)
    totals.set(session.issue_id, (totals.get(session.issue_id) ?? 0) + elapsed)
    if (!session.ended_at && username && accountName(session.username) === username) {
      running.set(session.issue_id, {
        startedAt: session.started_at,
        seconds: elapsed,
      })
    }
  }
  return issues.map((issue) => {
    const active = running.get(issue.id)
    return {
      ...issue,
      timeTotalSeconds: totals.get(issue.id) ?? 0,
      timeRunning: Boolean(active),
      timeStartedAt: active?.startedAt ?? null,
      timeSessionSeconds: active?.seconds ?? 0,
    }
  })
}

function sessionSeconds(session, now) {
  if (session.ended_at) return Math.max(0, session.seconds ?? 0)
  const started = Date.parse(session.started_at)
  if (!Number.isFinite(started)) return 0
  return Math.max(0, Math.floor((now - started) / 1000))
}

function startIssueTimer(issueId, actor) {
  issueId = requireId(issueId, "Issue")
  const username = cleanActor(actor)
  const issue = requireDb()
    .prepare(
      `SELECT i.id, i.name, i.project_id, p.name AS project_name
       FROM issues i
       JOIN projects p ON p.id = i.project_id
       WHERE i.id = ?`
    )
    .get(issueId)
  if (!issue) throw new AppError("That issue was not found.")
  if (!timeTableReady()) {
    throw new AppError("Time tracking is not available in this database yet.")
  }
  const running = runningSession(username)
  if (running && running.issue_id === issueId) {
    return withIssueTime([getIssue(issueId)], username)[0]
  }
  withTransaction(() => {
    if (running) pauseSession(running)
    const now = new Date().toISOString()
    requireDb()
      .prepare(
        `INSERT INTO time_sessions (
           id, issue_id, project_id, issue_name, project_name, username, started_at, ended_at, seconds
         ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)`
      )
      .run(
        randomUUID(),
        issue.id,
        issue.project_id,
        issue.name,
        issue.project_name,
        username,
        now
      )
  })
  return withIssueTime([getIssue(issueId)], username)[0]
}

function pauseIssueTimer(issueId, actor) {
  issueId = requireId(issueId, "Issue")
  const username = cleanActor(actor)
  const running = runningSession(username)
  if (!running || running.issue_id !== issueId) {
    throw new AppError("No timer is running for that issue.")
  }
  pauseSession(running)
  return withIssueTime([getIssue(issueId)], username)[0]
}

function runningSession(username) {
  if (!timeTableReady()) return null
  return (
    requireDb()
      .prepare(
        `SELECT id, issue_id, started_at
         FROM time_sessions
         WHERE username = ? COLLATE NOCASE AND ended_at IS NULL`
      )
      .get(username) ?? null
  )
}

function pauseSession(session) {
  const ended = Date.now()
  const started = Date.parse(session.started_at)
  const seconds = Number.isFinite(started)
    ? Math.max(0, Math.floor((ended - started) / 1000))
    : 0
  requireDb()
    .prepare(
      "UPDATE time_sessions SET ended_at = ?, seconds = ? WHERE id = ? AND ended_at IS NULL"
    )
    .run(new Date(ended).toISOString(), seconds, session.id)
}

function summarizeIssueTime(issueId, nowMs = Date.now()) {
  issueId = requireId(issueId, "Issue")
  const summary = { totalSeconds: 0, byUser: {}, days: [] }
  if (!timeTableReady()) return summary
  const sessions = requireDb()
    .prepare(
      `SELECT username, started_at, ended_at, seconds
       FROM time_sessions WHERE issue_id = ?`
    )
    .all(issueId)
  const days = new Map()
  for (const session of sessions) {
    const started = Date.parse(session.started_at)
    const ended = session.ended_at ? Date.parse(session.ended_at) : nowMs
    if (!Number.isFinite(started) || !Number.isFinite(ended) || ended <= started) continue
    const username = accountName(session.username)
    const total = session.ended_at
      ? Math.max(0, session.seconds ?? 0)
      : Math.max(0, Math.floor((ended - started) / 1000))
    summary.totalSeconds += total
    summary.byUser[username] = (summary.byUser[username] ?? 0) + total
    const slices = millisecondsByDay(started, ended)
    for (const [day, milliseconds] of slices) {
      const seconds = Math.floor(milliseconds / 1000)
      if (seconds === 0) continue
      const entry = days.get(day) ?? { day, seconds: 0, byUser: {} }
      entry.seconds += seconds
      entry.byUser[username] = (entry.byUser[username] ?? 0) + seconds
      days.set(day, entry)
    }
  }
  summary.days = [...days.values()].sort((left, right) =>
    right.day.localeCompare(left.day)
  )
  return summary
}

function millisecondsByDay(started, ended) {
  const slices = new Map()
  let cursor = started
  while (cursor < ended) {
    const day = calendarDay(new Date(cursor))
    const next = startOfNextDay(cursor)
    const sliceEnd = Math.min(ended, next)
    slices.set(day, (slices.get(day) ?? 0) + (sliceEnd - cursor))
    cursor = sliceEnd
  }
  return slices
}

function startOfNextDay(ms) {
  const day = calendarDay(new Date(ms))
  let hi = ms + 26 * 60 * 60 * 1000
  let lo = ms
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (calendarDay(new Date(mid)) === day) lo = mid
    else hi = mid
  }
  return hi
}

function assertBelongs(table, id, projectId, label) {
  const row = requireDb()
    .prepare(`SELECT project_id FROM ${table} WHERE id = ?`)
    .get(id)
  if (!row || row.project_id !== projectId) {
    throw new AppError(`That ${label} is not on this project.`)
  }
}

function readIssueInput(input, existingProjectId) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("That issue is not valid.")
  }
  const projectId = existingProjectId ?? requireId(input.projectId, "Project")
  assertProject(projectId)
  const name = cleanName(input.name, "Issue name", LIMITS.issueName)
  const description = cleanText(input.description, "Description", LIMITS.description, true)
  const rung = cleanText(input.rung, "Rung", LIMITS.rung, false)
  const programId = optionalId(input.programId)
  const routineId = optionalId(input.routineId)
  const typeId = requireId(input.typeId, "Type")
  const status = cleanStatus(input.status)
  const priority = cleanPriority(input.priority)
  const dueDate = cleanDueDate(input.dueDate)
  if (programId) assertBelongs("programs", programId, projectId, "program")
  if (routineId) {
    assertBelongs("routines", routineId, projectId, "routine")
    const routine = requireDb()
      .prepare("SELECT program_id FROM routines WHERE id = ?")
      .get(routineId)
    if (!routine.program_id) {
      throw new AppError("That routine is not assigned to a program yet.")
    }
    if (routine.program_id !== programId) {
      throw new AppError("That routine is not in the selected program.")
    }
  }
  const type = requireDb()
    .prepare("SELECT id FROM issue_types WHERE id = ?")
    .get(typeId)
  if (!type) throw new AppError("That type was not found.")
  return {
    projectId,
    name,
    description,
    programId,
    routineId,
    rung,
    typeId,
    status,
    priority,
    dueDate,
  }
}

function createIssue(input, actor) {
  const fields = readIssueInput(input, null)
  const claimedBy = claimedByForCreate(input)
  const resolvedBy = resolvedByFor(null, fields.status, null, actor)
  const now = new Date().toISOString()
  const resolvedAt = resolvedAtFor(null, fields.status, null, now)
  const existing = countOf(
    "SELECT COUNT(*) AS n FROM issues WHERE project_id = ?",
    fields.projectId
  )
  if (existing >= LIMITS.issuesPerProject) {
    throw new AppError("This project already has 5000 issues.")
  }
  const id = randomUUID()
  requireDb()
    .prepare(
      `INSERT INTO issues (
         id, project_id, name, description, program_id, routine_id, rung, type_id, status,
         priority, due_date, claimed_by, resolved_by, resolved_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      fields.projectId,
      fields.name,
      fields.description,
      fields.programId,
      fields.routineId,
      fields.rung,
      fields.typeId,
      fields.status,
      fields.priority,
      fields.dueDate,
      claimedBy,
      resolvedBy,
      resolvedAt,
      now,
      now
    )
  return getIssue(id)
}

function claimedByForCreate(input) {
  if (!input || input.assigneeId === undefined || input.assigneeId === null || input.assigneeId === "") {
    return null
  }
  const userId = requireId(input.assigneeId, "User")
  const user = requireDb()
    .prepare("SELECT username FROM users WHERE id = ?")
    .get(userId)
  if (!user) throw new AppError("That user was not found.")
  return cleanActor(user.username)
}

function updateIssue(id, input, actor) {
  id = requireId(id, "Issue")
  const current = requireDb()
    .prepare(
      "SELECT project_id, status, resolved_by, resolved_at FROM issues WHERE id = ?"
    )
    .get(id)
  if (!current) throw new AppError("That issue was not found.")
  const fields = readIssueInput(input, current.project_id)
  const resolvedBy = resolvedByFor(
    current.status,
    fields.status,
    current.resolved_by,
    actor
  )
  const now = new Date().toISOString()
  const resolvedAt = resolvedAtFor(
    current.status,
    fields.status,
    current.resolved_at,
    now
  )
  withTransaction(() => {
    if (fields.status === "resolved") pauseRunningTimersForIssue(id)
    requireDb()
      .prepare(
        `UPDATE issues
         SET name = ?, description = ?, program_id = ?, routine_id = ?, rung = ?, type_id = ?, status = ?, priority = ?, due_date = ?, resolved_by = ?, resolved_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        fields.name,
        fields.description,
        fields.programId,
        fields.routineId,
        fields.rung,
        fields.typeId,
        fields.status,
        fields.priority,
        fields.dueDate,
        resolvedBy,
        resolvedAt,
        now,
        id
      )
  })
  return getIssue(id)
}

function setIssueStatus(id, status, actor) {
  id = requireId(id, "Issue")
  status = cleanStatus(status)
  if (status !== "open" && status !== "resolved") {
    throw new AppError("Status must be open or resolved.")
  }
  const current = requireDb()
    .prepare("SELECT status, resolved_by, resolved_at FROM issues WHERE id = ?")
    .get(id)
  if (!current) throw new AppError("That issue was not found.")
  const resolvedBy = resolvedByFor(current.status, status, current.resolved_by, actor)
  const now = new Date().toISOString()
  const resolvedAt = resolvedAtFor(
    current.status,
    status,
    current.resolved_at,
    now
  )
  withTransaction(() => {
    if (status === "resolved") pauseRunningTimersForIssue(id)
    requireDb()
      .prepare(
        "UPDATE issues SET status = ?, resolved_by = ?, resolved_at = ?, updated_at = ? WHERE id = ?"
      )
      .run(status, resolvedBy, resolvedAt, now, id)
  })
  return getIssue(id)
}

function pauseRunningTimersForIssue(issueId) {
  if (!timeTableReady()) return
  const running = requireDb()
    .prepare(
      `SELECT id, issue_id, started_at
       FROM time_sessions
       WHERE issue_id = ? AND ended_at IS NULL`
    )
    .all(issueId)
  for (const session of running) pauseSession(session)
}

function claimIssue(id, actor) {
  id = requireId(id, "Issue")
  const name = cleanActor(actor)
  const now = new Date().toISOString()
  const result = requireDb()
    .prepare("UPDATE issues SET claimed_by = ?, updated_at = ? WHERE id = ?")
    .run(name, now, id)
  if (result.changes !== 1) throw new AppError("That issue was not found.")
  return getIssue(id)
}

function assignIssue(id, userId) {
  id = requireId(id, "Issue")
  userId = requireId(userId, "User")
  const user = requireDb()
    .prepare("SELECT username FROM users WHERE id = ?")
    .get(userId)
  if (!user) throw new AppError("That user was not found.")
  const name = cleanActor(user.username)
  const now = new Date().toISOString()
  const result = requireDb()
    .prepare("UPDATE issues SET claimed_by = ?, updated_at = ? WHERE id = ?")
    .run(name, now, id)
  if (result.changes !== 1) throw new AppError("That issue was not found.")
  return getIssue(id)
}

function releaseIssue(id, actor, options = {}) {
  id = requireId(id, "Issue")
  const name = cleanActor(actor)
  const editor = options.editor === true
  const current = requireDb()
    .prepare("SELECT claimed_by FROM issues WHERE id = ?")
    .get(id)
  if (!current) throw new AppError("That issue was not found.")
  if (!current.claimed_by) throw new AppError("That issue is unclaimed.")
  if (!editor && accountName(current.claimed_by) !== name) {
    throw new AppError("Only the person who claimed this issue can release it.")
  }
  const now = new Date().toISOString()
  requireDb()
    .prepare("UPDATE issues SET claimed_by = NULL, updated_at = ? WHERE id = ?")
    .run(now, id)
  return getIssue(id)
}

function mapUser(row) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function findUserByName(name) {
  const row = requireDb()
    .prepare(
      `SELECT id, username, full_name, created_at, updated_at
       FROM users WHERE username = ? COLLATE NOCASE`
    )
    .get(name)
  return row ? mapUser(row) : null
}

function ensureUser(actor) {
  const name = cleanActor(actor)
  const existing = findUserByName(name)
  if (existing) return existing
  const id = randomUUID()
  const now = new Date().toISOString()
  try {
    requireDb()
      .prepare(
        `INSERT INTO users (id, username, full_name, created_at, updated_at)
         VALUES (?, ?, '', ?, ?)`
      )
      .run(id, name, now, now)
  } catch (error) {
    const raced = findUserByName(name)
    if (raced) return raced
    throw mapUnique(error, "That user is already registered.")
  }
  const created = findUserByName(name)
  if (!created) throw new AppError("Could not save that user.")
  return created
}

function listUsers() {
  const rows = requireDb()
    .prepare(
      `SELECT id, username, full_name, created_at, updated_at
       FROM users
       ORDER BY username COLLATE NOCASE`
    )
    .all()
  return rows.map(mapUser)
}

function saveUserNames(entries) {
  if (!Array.isArray(entries)) throw new AppError("That request is not valid.")
  const now = new Date().toISOString()
  const db = requireDb()
  const select = db.prepare("SELECT id, full_name FROM users WHERE id = ?")
  const update = db.prepare("UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?")
  withTransaction(() => {
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") {
        throw new AppError("That request is not valid.")
      }
      const id = requireId(entry.id, "User")
      const fullName = cleanText(entry.fullName, "Full name", LIMITS.fullName, false)
      const row = select.get(id)
      if (!row) throw new AppError("That user was not found.")
      if ((row.full_name ?? "") === fullName) continue
      update.run(fullName, now, id)
    }
  })
  return listUsers()
}

function deleteUser(id) {
  id = requireId(id, "User")
  const result = requireDb().prepare("DELETE FROM users WHERE id = ?").run(id)
  if (result.changes !== 1) throw new AppError("That user was not found.")
  return null
}

function deleteIssue(id) {
  id = requireId(id, "Issue")
  const result = requireDb().prepare("DELETE FROM issues WHERE id = ?").run(id)
  if (result.changes !== 1) throw new AppError("That issue was not found.")
  return null
}

function cleanReportDate(value, label) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null
  }
  try {
    return cleanDueDate(value)
  } catch {
    throw new AppError(`Enter the ${label} as MM/DD/YYYY.`)
  }
}

function cleanReportName(value, label) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null
  }
  if (typeof value !== "string") throw new AppError(`That ${label} is not valid.`)
  const name = value.trim()
  if (!name || name.length > LIMITS.optionName) {
    throw new AppError(`That ${label} is not valid.`)
  }
  return name
}

function startOfCalendarDay(day) {
  let ms = Date.parse(`${day}T12:00:00.000Z`)
  for (let step = 0; step < 48 && calendarDay(new Date(ms)) !== day; step += 1) {
    ms += calendarDay(new Date(ms)) < day ? 60 * 60 * 1000 : -60 * 60 * 1000
  }
  let hi = ms
  let lo = ms - 26 * 60 * 60 * 1000
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (calendarDay(new Date(mid)) === day) hi = mid
    else lo = mid
  }
  return hi
}

function dayInRange(day, from, to) {
  if (from && day < from) return false
  if (to && day > to) return false
  return true
}

function sameName(left, right) {
  return (
    String(left ?? "").localeCompare(String(right ?? ""), undefined, {
      sensitivity: "base",
    }) === 0
  )
}

function readReportFilters(input, editor) {
  const filters = input && typeof input === "object" && !Array.isArray(input) ? input : {}
  const from = cleanReportDate(filters.from, "start date")
  const to = cleanReportDate(filters.to, "end date")
  if (from && to && from > to) {
    throw new AppError("The start date must be on or before the end date.")
  }
  const projectId = optionalId(filters.projectId)
  if (projectId) assertProject(projectId)
  const programId = optionalId(filters.programId)
  const routineId = optionalId(filters.routineId)
  const typeId = optionalId(filters.typeId)
  if (programId) {
    const program = requireDb()
      .prepare("SELECT project_id FROM programs WHERE id = ?")
      .get(programId)
    if (!program) throw new AppError("That program was not found.")
    if (projectId && program.project_id !== projectId) {
      throw new AppError("That program is not on this project.")
    }
  }
  if (routineId) {
    const routine = requireDb()
      .prepare("SELECT project_id, program_id FROM routines WHERE id = ?")
      .get(routineId)
    if (!routine) throw new AppError("That routine was not found.")
    if (projectId && routine.project_id !== projectId) {
      throw new AppError("That routine is not on this project.")
    }
    if (programId && routine.program_id !== programId) {
      throw new AppError("That routine is not in the selected program.")
    }
  }
  if (typeId) {
    const type = requireDb().prepare("SELECT id FROM issue_types WHERE id = ?").get(typeId)
    if (!type) throw new AppError("That type was not found.")
  }
  const usernames = []
  if (editor && Array.isArray(filters.usernames)) {
    const seen = new Set()
    for (const value of filters.usernames) {
      const name = cleanActor(value)
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      usernames.push(name)
    }
  }
  return {
    from,
    to,
    projectId,
    programId,
    routineId,
    typeId,
    programName: programId ? null : cleanReportName(filters.programName, "program"),
    routineName: routineId ? null : cleanReportName(filters.routineName, "routine"),
    usernames,
    rangeStart: from ? startOfCalendarDay(from) : null,
    rangeEnd: to ? startOfNextDay(startOfCalendarDay(to) + 12 * 60 * 60 * 1000) : null,
  }
}

function matchesIssueFilters(row, filters) {
  if (filters.projectId && row.project_id !== filters.projectId) return false
  if (filters.programId && row.program_id !== filters.programId) return false
  if (filters.routineId && row.routine_id !== filters.routineId) return false
  if (filters.typeId && row.type_id !== filters.typeId) return false
  if (filters.programName && !sameName(row.program_name, filters.programName)) return false
  if (filters.routineName && !sameName(row.routine_name, filters.routineName)) return false
  return true
}

function userSelected(name, usernames) {
  if (usernames.length === 0) return true
  const key = accountName(name).toLowerCase()
  return usernames.some((item) => item.toLowerCase() === key)
}

function addCount(map, name) {
  const label = name || "None"
  map.set(label, (map.get(label) ?? 0) + 1)
}

function sortedCounts(map) {
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
}

function addSeconds(map, name, seconds) {
  const label = name || "None"
  map.set(label, (map.get(label) ?? 0) + seconds)
}

function sortedSeconds(map) {
  return [...map.entries()]
    .map(([name, seconds]) => ({ name, seconds }))
    .sort((left, right) => right.seconds - left.seconds || left.name.localeCompare(right.name))
}

function eachDay(from, to) {
  if (!from || !to) return null
  const days = []
  let cursor = startOfCalendarDay(from) + 12 * 60 * 60 * 1000
  const end = startOfCalendarDay(to) + 12 * 60 * 60 * 1000
  while (cursor <= end && days.length < 800) {
    days.push(calendarDay(new Date(cursor)))
    cursor = startOfNextDay(cursor) + 12 * 60 * 60 * 1000
  }
  return days
}

function reportOptions(editor) {
  const db = requireDb()
  return {
    editor: editor === true,
    projects: db
      .prepare("SELECT id, name FROM projects ORDER BY name COLLATE NOCASE")
      .all()
      .map((row) => ({ id: row.id, name: row.name })),
    programs: db
      .prepare(
        "SELECT id, project_id, name FROM programs ORDER BY name COLLATE NOCASE"
      )
      .all()
      .map((row) => ({ id: row.id, projectId: row.project_id, name: row.name })),
    routines: db
      .prepare(
        `SELECT id, project_id, program_id, name FROM routines
         ORDER BY name COLLATE NOCASE`
      )
      .all()
      .map((row) => ({
        id: row.id,
        projectId: row.project_id,
        programId: row.program_id,
        name: row.name,
      })),
    types: listTypes().map((type) => ({ id: type.id, name: type.name })),
    users: editor === true ? listUsers() : [],
  }
}

function runReport(input, actor, editor) {
  const me = cleanActor(actor)
  const canSeeEveryone = editor === true
  const filters = readReportFilters(input, canSeeEveryone)
  const db = requireDb()
  const resolvedRows = db
    .prepare(
      `SELECT
         i.id,
         i.name,
         i.project_id,
         pr.name AS project_name,
         i.program_id,
         p.name AS program_name,
         i.routine_id,
         r.name AS routine_name,
         i.type_id,
         t.name AS type_name,
         i.resolved_by,
         COALESCE(i.resolved_at, i.updated_at) AS resolved_at
       FROM issues i
       JOIN projects pr ON pr.id = i.project_id
       LEFT JOIN programs p ON p.id = i.program_id
       LEFT JOIN routines r ON r.id = i.routine_id
       LEFT JOIN issue_types t ON t.id = i.type_id
       WHERE i.status = 'resolved'`
    )
    .all()

  const resolved = []
  const resolvedDays = new Map()
  const resolvedProjects = new Map()
  const resolvedTypes = new Map()
  const resolvedPrograms = new Map()
  const resolvedRoutines = new Map()
  const resolvedPeople = new Map()
  for (const row of resolvedRows) {
    if (!matchesIssueFilters(row, filters)) continue
    const resolvedAt = Date.parse(row.resolved_at)
    if (!Number.isFinite(resolvedAt)) continue
    const day = calendarDay(new Date(resolvedAt))
    if (!dayInRange(day, filters.from, filters.to)) continue
    if (canSeeEveryone && !userSelected(row.resolved_by, filters.usernames)) continue
    resolved.push({
      id: row.id,
      name: row.name,
      projectName: row.project_name,
      programName: row.program_name ?? null,
      routineName: row.routine_name ?? null,
      typeName: row.type_name ?? null,
      resolvedBy: row.resolved_by ?? null,
      resolvedAt: row.resolved_at,
      day,
    })
    resolvedDays.set(day, (resolvedDays.get(day) ?? 0) + 1)
    addCount(resolvedProjects, row.project_name)
    addCount(resolvedTypes, row.type_name)
    addCount(resolvedPrograms, row.program_name)
    addCount(resolvedRoutines, row.routine_name)
    addCount(resolvedPeople, row.resolved_by)
  }
  resolved.sort((left, right) => right.resolvedAt.localeCompare(left.resolvedAt) || left.name.localeCompare(right.name))

  const nowMs = Date.now()
  const issueTotals = new Map()
  const sessions = timeTableReady()
    ? db
        .prepare(
          `SELECT
             s.id,
             s.issue_id,
             s.project_id,
             s.issue_name,
             s.project_name,
             s.username,
             s.started_at,
             s.ended_at,
             i.program_id,
             i.routine_id,
             i.type_id,
             p.name AS program_name,
             r.name AS routine_name,
             t.name AS type_name,
             pr.name AS live_project_name
           FROM time_sessions s
           LEFT JOIN issues i ON i.id = s.issue_id
           LEFT JOIN programs p ON p.id = i.program_id
           LEFT JOIN routines r ON r.id = i.routine_id
           LEFT JOIN issue_types t ON t.id = i.type_id
           LEFT JOIN projects pr ON pr.id = COALESCE(i.project_id, s.project_id)`
        )
        .all()
    : []

  const ownDays = new Map()
  const totalDays = new Map()
  const ownProjects = new Map()
  const totalProjects = new Map()
  const ownTypes = new Map()
  const totalTypes = new Map()
  const ownPrograms = new Map()
  const totalPrograms = new Map()
  const ownIssues = new Map()
  const usersTime = new Map()
  const timeLog = []
  let ownSeconds = 0
  let totalSeconds = 0

  for (const session of sessions) {
    const started = Date.parse(session.started_at)
    const ended = session.ended_at ? Date.parse(session.ended_at) : nowMs
    if (!Number.isFinite(started) || !Number.isFinite(ended) || ended <= started) continue
    if (session.issue_id) {
      let lifetime = 0
      for (const milliseconds of millisecondsByDay(started, ended).values()) {
        lifetime += Math.floor(milliseconds / 1000)
      }
      issueTotals.set(
        session.issue_id,
        (issueTotals.get(session.issue_id) ?? 0) + lifetime
      )
    }
    if (filters.projectId && session.project_id !== filters.projectId) continue
    const needsIssue =
      filters.programId ||
      filters.routineId ||
      filters.typeId ||
      filters.programName ||
      filters.routineName
    if (needsIssue) {
      if (!session.issue_id || !session.type_id) continue
      if (
        !matchesIssueFilters(
          {
            project_id: session.project_id,
            program_id: session.program_id,
            routine_id: session.routine_id,
            type_id: session.type_id,
            program_name: session.program_name,
            routine_name: session.routine_name,
          },
          filters
        )
      ) {
        continue
      }
    }
    const clipStart =
      filters.rangeStart === null ? started : Math.max(started, filters.rangeStart)
    const clipEnd = filters.rangeEnd === null ? ended : Math.min(ended, filters.rangeEnd)
    if (clipEnd <= clipStart) continue
    const username = accountName(session.username)
    const mine = username.toLowerCase() === me.toLowerCase()
    const inEditorScope = canSeeEveryone && userSelected(username, filters.usernames)
    const inTotal = canSeeEveryone ? inEditorScope : true
    const inOwn = canSeeEveryone ? inEditorScope : mine
    const slices = millisecondsByDay(clipStart, clipEnd)
    let sessionSeconds = 0
    for (const [day, milliseconds] of slices) {
      const seconds = Math.floor(milliseconds / 1000)
      if (seconds === 0) continue
      sessionSeconds += seconds
      if (inTotal) totalDays.set(day, (totalDays.get(day) ?? 0) + seconds)
      if (inOwn) ownDays.set(day, (ownDays.get(day) ?? 0) + seconds)
    }
    if (sessionSeconds === 0) continue
    const projectName = session.live_project_name || session.project_name || "None"
    const issueKey = `${session.issue_id ?? ""}:${session.issue_name}:${projectName}`
    const issueEntry = ownIssues.get(issueKey) ?? {
      name: session.issue_name,
      projectName,
      seconds: 0,
      totalSeconds: 0,
    }
    if (inTotal) {
      totalSeconds += sessionSeconds
      issueEntry.totalSeconds += sessionSeconds
      addSeconds(totalProjects, projectName, sessionSeconds)
      addSeconds(totalTypes, session.type_name, sessionSeconds)
      addSeconds(totalPrograms, session.program_name, sessionSeconds)
    }
    if (inOwn) {
      ownSeconds += sessionSeconds
      issueEntry.seconds += sessionSeconds
      addSeconds(ownProjects, projectName, sessionSeconds)
      addSeconds(ownTypes, session.type_name, sessionSeconds)
      addSeconds(ownPrograms, session.program_name, sessionSeconds)
      if (canSeeEveryone) addSeconds(usersTime, username, sessionSeconds)
      timeLog.push({
        id: session.id,
        issueName: session.issue_name,
        projectName,
        programName: session.program_name ?? null,
        routineName: session.routine_name ?? null,
        typeName: session.type_name ?? null,
        username: canSeeEveryone ? username : me,
        startedAt: session.started_at,
        endedAt: session.ended_at,
        seconds: sessionSeconds,
        running: !session.ended_at,
      })
    }
    if (inTotal || inOwn) ownIssues.set(issueKey, issueEntry)
  }

  for (const row of resolved) {
    row.totalSeconds = issueTotals.get(row.id) ?? 0
  }

  timeLog.sort((left, right) => right.startedAt.localeCompare(left.startedAt))
  const issueRows = [...ownIssues.values()]
    .filter((row) => (canSeeEveryone ? row.seconds > 0 : row.totalSeconds > 0))
    .sort(
      (left, right) =>
        right.totalSeconds - left.totalSeconds || left.name.localeCompare(right.name)
    )

  const dayKeys = eachDay(filters.from, filters.to) ?? [
    ...new Set([...resolvedDays.keys(), ...ownDays.keys(), ...totalDays.keys()]),
  ].sort()

  return {
    editor: canSeeEveryone,
    resolvedCount: resolved.length,
    ownSeconds,
    totalSeconds,
    resolved,
    resolvedByDay: dayKeys.map((day) => ({
      day,
      count: resolvedDays.get(day) ?? 0,
    })),
    resolvedByProject: sortedCounts(resolvedProjects),
    resolvedByType: sortedCounts(resolvedTypes),
    resolvedByProgram: sortedCounts(resolvedPrograms),
    resolvedByRoutine: sortedCounts(resolvedRoutines),
    resolvedByPerson: sortedCounts(resolvedPeople),
    timeByDay: dayKeys.map((day) => ({
      day,
      seconds: ownDays.get(day) ?? 0,
      totalSeconds: totalDays.get(day) ?? 0,
    })),
    timeByIssue: issueRows,
    timeByProject: mergeTimeGroups(ownProjects, totalProjects, canSeeEveryone),
    timeByType: mergeTimeGroups(ownTypes, totalTypes, canSeeEveryone),
    timeByProgram: mergeTimeGroups(ownPrograms, totalPrograms, canSeeEveryone),
    timeByUser: canSeeEveryone ? sortedSeconds(usersTime) : [],
    timeLog: canSeeEveryone
      ? timeLog
      : timeLog.filter((row) => row.username.toLowerCase() === me.toLowerCase()),
  }
}

function mergeTimeGroups(own, total, editor) {
  const names = new Set([...own.keys(), ...total.keys()])
  return [...names]
    .map((name) => ({
      name,
      seconds: own.get(name) ?? 0,
      totalSeconds: total.get(name) ?? 0,
    }))
    .filter((row) => (editor ? row.seconds > 0 : row.totalSeconds > 0))
    .sort(
      (left, right) =>
        right.totalSeconds - left.totalSeconds || left.name.localeCompare(right.name)
    )
}

module.exports = {
  AppError,
  openDatabase,
  closeDatabase,
  getDataFilePath,
  listProjects,
  createProject,
  renameProject,
  deleteProject,
  moveProject,
  setProjectAcd,
  importProjectNames,
  listFolders,
  createFolder,
  renameFolder,
  deleteFolder,
  listPrograms,
  createProgram,
  renameProgram,
  deleteProgram,
  listRoutines,
  createRoutine,
  renameRoutine,
  assignRoutine,
  deleteRoutine,
  listTypes,
  createType,
  renameType,
  deleteType,
  listIssues,
  listClaimedIssues,
  startIssueTimer,
  pauseIssueTimer,
  summarizeIssueTime,
  createIssue,
  updateIssue,
  setIssueStatus,
  claimIssue,
  assignIssue,
  releaseIssue,
  deleteIssue,
  reportOptions,
  runReport,
  ensureUser,
  listUsers,
  saveUserNames,
  deleteUser,
}
