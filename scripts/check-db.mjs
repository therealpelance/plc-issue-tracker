import assert from "node:assert/strict"
import { calendarDay, dueAttention } from "../src/lib/dates.ts"
import { mkdtempSync, rmSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const db = require("../electron/db.cjs")

test("claimed issues are listed for that person across projects", () => {
  db.openDatabase(":memory:")
  try {
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const packer = db.createProject("Packer")
    const filler = db.createProject("Filler")
    const mine = db.createIssue({
      projectId: packer.id,
      name: "Mine",
      description: "",
      programId: null,
      routineId: null,
      rung: "2",
      typeId: bug.id,
    })
    const theirs = db.createIssue({
      projectId: filler.id,
      name: "Theirs",
      description: "",
      programId: null,
      routineId: null,
      rung: "",
      typeId: bug.id,
    })
    db.createIssue({
      projectId: filler.id,
      name: "Unclaimed",
      description: "",
      programId: null,
      routineId: null,
      rung: "",
      typeId: bug.id,
    })
    db.claimIssue(mine.id, "SHOP\\ada")
    db.claimIssue(theirs.id, "bob")
    assert.deepEqual(
      db.listClaimedIssues("ada").map((issue) => issue.name),
      ["Mine"]
    )
    assert.equal(db.listClaimedIssues("ada")[0].projectId, packer.id)
    assert.deepEqual(
      db.listClaimedIssues("bob").map((issue) => issue.name),
      ["Theirs"]
    )
  } finally {
    db.closeDatabase()
  }
})

test("projects keep their own programs and routines, types are global", () => {
  db.openDatabase(":memory:")
  try {
    const types = db.listTypes()
    assert.deepEqual(
      types.map((type) => type.name),
      ["Bug", "New feature", "Change"]
    )
    assert.equal(
      types.every((type) => type.builtin),
      true
    )

    const packer = db.createProject("Line 3 Packer")
    assert.deepEqual(db.listPrograms(packer.id), [])
    assert.deepEqual(db.listRoutines(packer.id), [])

    const program = db.createProgram(packer.id, "MainProgram")
    const routine = db.createRoutine(packer.id, program.id, "AutoCycle")
    assert.throws(
      () => db.createProgram(packer.id, " mainprogram "),
      /already on this project/
    )

    const bug = types.find((type) => type.name === "Bug")
    const issue = db.createIssue({
      projectId: packer.id,
      name: "Conveyor will not restart",
      description: "After an e-stop, rung never seals in.",
      programId: program.id,
      routineId: routine.id,
      rung: "14",
      typeId: bug.id,
      status: "open",
    })
    assert.equal(issue.programName, "MainProgram")
    assert.equal(issue.routineName, "AutoCycle")
    assert.equal(issue.rung, "14")
    assert.equal(issue.typeName, "Bug")
    assert.equal(issue.priority, "medium")
    assert.equal(issue.dueDate, null)
    assert.throws(
      () =>
        db.updateIssue(
          issue.id,
          {
            name: issue.name,
            description: issue.description,
            programId: issue.programId,
            routineId: issue.routineId,
            rung: issue.rung,
            typeId: issue.typeId,
            status: issue.status,
            priority: "critical",
            dueDate: "02/31/2026",
          },
          "ada"
        ),
      /not a real date/
    )
    const scheduled = db.updateIssue(
      issue.id,
      {
        name: issue.name,
        description: issue.description,
        programId: issue.programId,
        routineId: issue.routineId,
        rung: issue.rung,
        typeId: issue.typeId,
        status: issue.status,
        priority: "critical",
        dueDate: "12/09/2026",
      },
      "ada"
    )
    assert.equal(scheduled.priority, "critical")
    assert.equal(scheduled.dueDate, "2026-12-09")

    assert.throws(() => db.deleteProgram(program.id), /still uses this program/)
    const alarm = db.createProgram(packer.id, "Alarm")
    const alarmRoutine = db.createRoutine(packer.id, alarm.id, "AutoCycle")
    assert.notEqual(alarmRoutine.id, routine.id)
    assert.throws(
      () =>
        db.updateIssue(
          issue.id,
          {
            name: issue.name,
            description: issue.description,
            programId: program.id,
            routineId: alarmRoutine.id,
            rung: issue.rung,
            typeId: issue.typeId,
            status: issue.status,
            priority: "medium",
            dueDate: null,
          },
          "ada"
        ),
      /not in the selected program/
    )
    assert.throws(() => db.deleteProgram(alarm.id), /still belongs/)
    assert.throws(() => db.deleteType(bug.id), /stay available/)
    assert.throws(() => db.renameType(bug.id, "Defect"), /stay as they are/)

    const safety = db.createType("Safety")
    assert.throws(() => db.createType("safety"), /already exists/)

    const filler = db.createProject("Filler")
    assert.deepEqual(db.listPrograms(filler.id), [])
    assert.deepEqual(db.listRoutines(filler.id), [])
    assert.deepEqual(
      db.listTypes().map((type) => type.name),
      ["Bug", "New feature", "Change", "Safety"]
    )

    const fillerIssue = db.createIssue({
      projectId: filler.id,
      name: "Add cap check",
      description: "",
      programId: null,
      routineId: null,
      rung: "",
      typeId: safety.id,
    })
    assert.equal(fillerIssue.typeName, "Safety")
    assert.equal(fillerIssue.programId, null)
    assert.equal(fillerIssue.rung, "")

    assert.throws(
      () =>
        db.createIssue({
          projectId: filler.id,
          name: "Wrong program",
          description: "",
          programId: program.id,
          routineId: null,
          rung: "1",
          typeId: bug.id,
        }),
      /not on this project/
    )

    const renamed = db.renameProgram(program.id, "MainTask")
    assert.equal(renamed.name, "MainTask")
    const reread = db.listIssues(packer.id).find((item) => item.id === issue.id)
    assert.equal(reread?.programName, "MainTask")

    const resolved = db.setIssueStatus(issue.id, "resolved", "SHOP\\ada")
    assert.equal(resolved.status, "resolved")
    assert.equal(resolved.resolvedBy, "ada")
    assert.equal(resolved.claimedBy, null)
    const claimed = db.claimIssue(issue.id, "SHOP\\ada")
    assert.equal(claimed.claimedBy, "ada")
    assert.throws(
      () => db.releaseIssue(issue.id, "other"),
      /Only the person who claimed/
    )
    const reopened = db.setIssueStatus(issue.id, "open", "ada")
    assert.equal(reopened.status, "open")
    assert.equal(reopened.resolvedBy, null)
    assert.equal(reopened.claimedBy, "ada")
    const released = db.releaseIssue(issue.id, "ada")
    assert.equal(released.claimedBy, null)

    db.deleteProject(packer.id)
    assert.equal(
      db.listProjects().some((project) => project.id === packer.id),
      false
    )
    assert.equal(
      db.listTypes().some((type) => type.name === "Safety"),
      true
    )
    assert.equal(db.listIssues(filler.id).length, 1)

    const odd = db.createProject("Robert'); DROP TABLE issues;--")
    assert.equal(
      db.listProjects().some((project) => project.id === odd.id),
      true
    )
    assert.equal(db.listIssues(filler.id).length, 1)
  } finally {
    db.closeDatabase()
  }
})

test("folders group projects without deleting them", () => {
  db.openDatabase(":memory:")
  try {
    const line = db.createProject("Line 3")
    assert.equal(line.folderId, null)
    const folder = db.createFolder("Packaging")
    const moved = db.moveProject(line.id, folder.id)
    assert.equal(moved.folderId, folder.id)
    assert.equal(
      db.listProjects().find((project) => project.id === line.id).folderId,
      folder.id
    )
    assert.throws(() => db.createFolder(" packaging "), /already exists/)
    const outside = db.moveProject(line.id, null)
    assert.equal(outside.folderId, null)
    db.moveProject(line.id, folder.id)
    db.deleteFolder(folder.id)
    const remaining = db.listFolders()
    assert.equal(remaining.length, 1)
    assert.equal(remaining[0].system, true)
    assert.equal(remaining[0].name, "Archived Projects")
    const kept = db.listProjects().find((project) => project.id === line.id)
    assert.equal(kept.folderId, null)
    assert.equal(kept.name, "Line 3")
    assert.throws(() => db.moveProject(line.id, folder.id), /not found/)
  } finally {
    db.closeDatabase()
  }
})

test("Archived Projects stays in the database and keeps project history", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-archive-"))
  const file = join(dir, "issuehub.sqlite")
  try {
    db.openDatabase(file)
    const archive = db.listFolders().find((folder) => folder.system)
    assert.ok(archive)
    assert.equal(archive.name, "Archived Projects")
    const project = db.createProject("Retired line")
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const issue = db.createIssue(
      {
        projectId: project.id,
        name: "Old seal-in fault",
        description: "Kept for history",
        programId: null,
        routineId: null,
        rung: "12",
        typeId: bug.id,
        status: "resolved",
      },
      "ada"
    )
    const moved = db.moveProject(project.id, archive.id)
    assert.equal(moved.folderId, archive.id)
    assert.throws(() => db.renameFolder(archive.id, "Old jobs"), /permanent/)
    assert.throws(() => db.deleteFolder(archive.id), /permanent/)
    assert.throws(() => db.createFolder("Archived Projects"), /already exists/)
    db.closeDatabase()

    db.openDatabase(file)
    const again = db.listFolders().filter((folder) => folder.system)
    assert.equal(again.length, 1)
    assert.equal(again[0].id, archive.id)
    assert.equal(again[0].name, "Archived Projects")
    const kept = db.listProjects().find((item) => item.id === project.id)
    assert.equal(kept.folderId, archive.id)
    const history = db.listIssues(project.id)
    assert.equal(history.length, 1)
    assert.equal(history[0].id, issue.id)
    assert.equal(history[0].status, "resolved")
    const userFolder = db.createFolder("Packaging")
    const ordered = db.listFolders()
    assert.equal(ordered.at(-1).id, archive.id)
    assert.equal(ordered[0].id, userFolder.id)
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("an older database gains the archive folder beside existing folders", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-old-"))
  const file = join(dir, "issuehub.sqlite")
  const { DatabaseSync } = require("node:sqlite")
  const raw = new DatabaseSync(file)
  raw.exec(`
    CREATE TABLE folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO folders (id, name, created_at, updated_at)
    VALUES (
      'folder-packaging',
      'Packaging',
      '2026-01-01T00:00:00.000Z',
      '2026-01-01T00:00:00.000Z'
    );
  `)
  raw.close()
  try {
    db.openDatabase(file)
    const folders = db.listFolders()
    const packaging = folders.find((folder) => folder.id === "folder-packaging")
    const archive = folders.find((folder) => folder.system)
    assert.equal(packaging.system, false)
    assert.equal(packaging.name, "Packaging")
    assert.equal(archive.name, "Archived Projects")
    assert.equal(folders.at(-1).id, archive.id)
    db.closeDatabase()
    db.openDatabase(file)
    assert.equal(db.listFolders().filter((folder) => folder.system).length, 1)
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a user is recorded once, without a full name, the first time they are seen", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-users-"))
  const file = join(dir, "issuehub.sqlite")
  try {
    db.openDatabase(file)
    const ada = db.ensureUser("DOMAIN\\ada")
    assert.equal(ada.username, "ada")
    assert.equal(ada.fullName, "")
    const again = db.ensureUser("ada")
    assert.equal(again.id, ada.id)
    assert.equal(again.createdAt, ada.createdAt)
    assert.equal(again.fullName, "")
    const grace = db.ensureUser("grace")
    assert.deepEqual(
      db.listUsers().map((user) => user.username),
      ["ada", "grace"]
    )
    assert.throws(() => db.ensureUser("   "), /logged-in user/)
    db.closeDatabase()
    db.openDatabase(file)
    assert.equal(db.listUsers().length, 2)
    assert.equal(db.listUsers()[0].fullName, "")

    const named = db.saveUserNames([{ id: ada.id, fullName: "Ada Lovelace" }])
    assert.equal(named.find((user) => user.id === ada.id).fullName, "Ada Lovelace")
    const unchanged = db.listUsers().find((user) => user.id === ada.id)
    const skipped = db.saveUserNames([{ id: ada.id, fullName: "Ada Lovelace" }])
    assert.equal(
      skipped.find((user) => user.id === ada.id).updatedAt,
      unchanged.updatedAt
    )
    const cleared = db.saveUserNames([{ id: ada.id, fullName: "   " }])
    assert.equal(cleared.find((user) => user.id === ada.id).fullName, "")
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const project = db.createProject("Panel")
    const issue = db.createIssue({
      projectId: project.id,
      name: "Seal fault",
      description: "",
      programId: null,
      routineId: null,
      rung: "4",
      typeId: bug.id,
    })
    db.claimIssue(issue.id, "ada")
    db.deleteUser(grace.id)
    assert.equal(
      db.listUsers().some((user) => user.id === grace.id),
      false
    )
    assert.equal(db.listIssues(project.id)[0].claimedBy, "ada")
    assert.throws(() => db.deleteUser(grace.id), /not found/)
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("an editor can release an issue claimed by someone else", () => {
  db.openDatabase(":memory:")
  try {
    const project = db.createProject("Line")
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const issue = db.createIssue({
      projectId: project.id,
      name: "Sensor fault",
      description: "",
      programId: null,
      routineId: null,
      rung: "8",
      typeId: bug.id,
    })
    db.claimIssue(issue.id, "ada")
    assert.throws(
      () => db.releaseIssue(issue.id, "grace"),
      /Only the person who claimed/
    )
    const released = db.releaseIssue(issue.id, "grace", { editor: true })
    assert.equal(released.claimedBy, null)
    assert.throws(
      () => db.releaseIssue(issue.id, "grace", { editor: true }),
      /unclaimed/
    )
  } finally {
    db.closeDatabase()
  }
})

test("assigning an issue gives it to a registered user", () => {
  db.openDatabase(":memory:")
  try {
    const ada = db.ensureUser("ada")
    const grace = db.ensureUser("DOMAIN\\grace")
    const project = db.createProject("Line")
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const issue = db.createIssue({
      projectId: project.id,
      name: "Sensor fault",
      description: "",
      programId: null,
      routineId: null,
      rung: "8",
      typeId: bug.id,
    })
    const assigned = db.assignIssue(issue.id, grace.id)
    assert.equal(assigned.claimedBy, "grace")
    assert.equal(
      db.listClaimedIssues("grace").some((item) => item.id === issue.id),
      true
    )
    assert.equal(db.listClaimedIssues("ada").length, 0)
    const moved = db.assignIssue(issue.id, ada.id)
    assert.equal(moved.claimedBy, "ada")
    assert.equal(
      db.listClaimedIssues("ada").some((item) => item.id === issue.id),
      true
    )
    assert.throws(() => db.assignIssue(issue.id, "not-a-user"), /not found/)
    assert.throws(() => db.assignIssue("missing-issue", ada.id), /not found/)

    const claimedOnCreate = db.createIssue(
      {
        projectId: project.id,
        name: "Claimed while logging",
        description: "",
        programId: null,
        routineId: null,
        rung: "",
        typeId: bug.id,
        assigneeId: ada.id,
      },
      "ada"
    )
    assert.equal(claimedOnCreate.claimedBy, "ada")
    const assignedOnCreate = db.createIssue(
      {
        projectId: project.id,
        name: "Assigned while logging",
        description: "",
        programId: null,
        routineId: null,
        rung: "",
        typeId: bug.id,
        assigneeId: grace.id,
      },
      "ada"
    )
    assert.equal(assignedOnCreate.claimedBy, "grace")
    assert.equal(issue.claimedBy, null)
    assert.throws(
      () =>
        db.createIssue(
          {
            projectId: project.id,
            name: "Unknown person",
            description: "",
            programId: null,
            routineId: null,
            rung: "",
            typeId: bug.id,
            assigneeId: "not-a-user",
          },
          "ada"
        ),
      /not found/
    )
  } finally {
    db.closeDatabase()
  }
})

test("open issues due today or earlier color the project counts", () => {
  db.openDatabase(":memory:")
  try {
    const today = indianapolisDay()
    const project = db.createProject("Line 3")
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const base = {
      projectId: project.id,
      description: "",
      programId: null,
      routineId: null,
      rung: "1",
      typeId: bug.id,
      status: "open",
      priority: "medium",
    }
    db.createIssue({ ...base, name: "Late", dueDate: shiftDay(today, -1) })
    db.createIssue({ ...base, name: "Today", dueDate: today })
    db.createIssue({ ...base, name: "Later", dueDate: shiftDay(today, 1) })
    db.createIssue(
      {
        ...base,
        name: "Closed late",
        dueDate: shiftDay(today, -2),
        status: "resolved",
      },
      "ada"
    )
    const listed = db.listProjects().find((item) => item.id === project.id)
    assert.equal(listed.overdueCount, 1)
    assert.equal(listed.dueTodayCount, 1)
    assert.equal(listed.openIssueCount, 3)
    assert.equal(calendarDay(), today)
    const noon = new Date(`${today}T17:00:00.000Z`)
    assert.equal(dueAttention(shiftDay(today, -1), "open", noon), "overdue")
    assert.equal(dueAttention(today, "open", noon), "today")
    assert.equal(dueAttention(shiftDay(today, 1), "open", noon), null)
    assert.equal(dueAttention(shiftDay(today, -1), "resolved", noon), null)
  } finally {
    db.closeDatabase()
  }
})

function indianapolisDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Indianapolis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)
  const part = (type) => parts.find((item) => item.type === type)?.value ?? ""
  return `${part("year")}-${part("month")}-${part("day")}`
}

function shiftDay(iso, days) {
  const [year, month, day] = iso.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, "0")
  const nextDay = String(date.getUTCDate()).padStart(2, "0")
  return `${date.getUTCFullYear()}-${nextMonth}-${nextDay}`
}

test("a database file keeps issues after it is closed", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-"))
  const file = join(dir, "issuehub.sqlite")
  try {
    db.openDatabase(file)
    const project = db.createProject("Panel")
    const change = db.listTypes().find((type) => type.name === "Change")
    db.createIssue({
      projectId: project.id,
      name: "Retune timer",
      description: "T4:0",
      programId: null,
      routineId: null,
      rung: "0",
      typeId: change.id,
    })
    db.closeDatabase()

    db.openDatabase(file)
    const issues = db.listIssues(db.listProjects()[0].id)
    assert.equal(issues.length, 1)
    assert.equal(issues[0].name, "Retune timer")
    assert.equal(issues[0].rung, "0")
    assert.equal(issues[0].typeName, "Change")
    assert.deepEqual(
      db.listTypes().map((type) => type.name),
      ["Bug", "New feature", "Change"]
    )
    db.closeDatabase()
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("an older database keeps routines until each one is assigned to a program", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-routines-"))
  const file = join(dir, "old.sqlite")
  const raw = new DatabaseSync(file)
  raw.exec(`
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE programs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT NOT NULL,
      UNIQUE (project_id, name)
    );
    CREATE TABLE routines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT NOT NULL,
      UNIQUE (project_id, name)
    );
    CREATE TABLE issues (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      program_id TEXT,
      routine_id TEXT,
      rung TEXT NOT NULL DEFAULT '',
      type_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO projects (id, name, created_at, updated_at)
      VALUES ('p1', 'Packer', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
    INSERT INTO programs (id, project_id, name, created_at)
      VALUES ('prog1', 'p1', 'MainProgram', '2026-01-01T00:00:00.000Z');
    INSERT INTO routines (id, project_id, name, created_at)
      VALUES ('r1', 'p1', 'AutoCycle', '2026-01-01T00:00:00.000Z');
    INSERT INTO issues (
      id, project_id, name, description, program_id, routine_id, rung, type_id,
      status, created_at, updated_at
    ) VALUES (
      'i1', 'p1', 'Old fault', '', 'prog1', 'r1', '', 'type-bug',
      'open', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'
    );
  `)
  raw.close()
  try {
    db.openDatabase(file)
    const [routine] = db.listRoutines("p1")
    assert.equal(routine.id, "r1")
    assert.equal(routine.programId, null)
    assert.equal(routine.name, "AutoCycle")
    const bug = db.listTypes().find((type) => type.name === "Bug")
    assert.throws(
      () =>
        db.updateIssue(
          "i1",
          {
            name: "Old fault",
            description: "",
            programId: "prog1",
            routineId: "r1",
            rung: "",
            typeId: bug.id,
            status: "open",
          },
          "ada"
        ),
      /not assigned to a program/
    )
    const assigned = db.assignRoutine("r1", "prog1")
    assert.equal(assigned.programId, "prog1")
    assert.equal(assigned.programName, "MainProgram")
    const kept = db.listIssues("p1").find((item) => item.id === "i1")
    assert.equal(kept.routineName, "AutoCycle")
    assert.equal(kept.programName, "MainProgram")
    db.closeDatabase()
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("issue timers keep each person's time and the issue total", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-time-"))
  const file = join(dir, "time.sqlite")
  try {
    db.openDatabase(file)
    const project = db.createProject("Line 3")
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const first = db.createIssue({
      projectId: project.id,
      name: "First",
      description: "",
      programId: null,
      routineId: null,
      rung: "",
      typeId: bug.id,
    })
    const second = db.createIssue({
      projectId: project.id,
      name: "Second",
      description: "",
      programId: null,
      routineId: null,
      rung: "",
      typeId: bug.id,
    })
    const started = db.startIssueTimer(first.id, "ada")
    assert.equal(started.timeRunning, true)
    const moved = db.startIssueTimer(second.id, "ada")
    assert.equal(moved.timeRunning, true)
    const listed = db.listIssues(project.id, "ada")
    assert.equal(listed.find((issue) => issue.id === first.id)?.timeRunning, false)
    assert.equal(listed.find((issue) => issue.id === second.id)?.timeRunning, true)
    db.pauseIssueTimer(second.id, "ada")
    assert.throws(() => db.pauseIssueTimer(second.id, "ada"), /No timer is running/)
    db.closeDatabase()

    const raw = new DatabaseSync(file)
    const insert = raw.prepare(
      `INSERT INTO time_sessions (
         id, issue_id, project_id, issue_name, project_name, username, started_at, ended_at, seconds
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    insert.run(
      "ada-night",
      first.id,
      project.id,
      "First",
      "Line 3",
      "ada",
      "2026-12-21T04:30:00.000Z",
      "2026-12-21T05:30:00.000Z",
      3600
    )
    insert.run(
      "grace-day",
      first.id,
      project.id,
      "First",
      "Line 3",
      "grace",
      "2026-12-21T15:00:00.000Z",
      "2026-12-21T15:30:00.000Z",
      1800
    )
    raw.close()

    db.openDatabase(file)
    const summary = db.summarizeIssueTime(
      first.id,
      Date.parse("2026-12-21T18:00:00.000Z")
    )
    assert.equal(summary.byUser.ada >= 3600, true)
    assert.equal(summary.byUser.grace, 1800)
    assert.equal(summary.totalSeconds, summary.byUser.ada + summary.byUser.grace)
    const dec20 = summary.days.find((day) => day.day === "2026-12-20")
    const dec21 = summary.days.find((day) => day.day === "2026-12-21")
    assert.equal(dec20?.byUser.ada, 1800)
    assert.equal(dec21?.byUser.ada >= 1800, true)
    assert.equal(dec21?.byUser.grace, 1800)
    assert.equal(summary.days.some((day) => day.day === "2026-12-20"), true)
    assert.equal(summary.days.some((day) => day.day === "2026-12-21"), true)

    const old = new DatabaseSync(file)
    old.prepare(
      `INSERT INTO time_sessions (
         id, issue_id, project_id, issue_name, project_name, username, started_at, ended_at, seconds
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "ada-old",
      first.id,
      project.id,
      "First",
      "Line 3",
      "ada",
      "2026-11-01T15:00:00.000Z",
      "2026-11-01T15:10:00.000Z",
      600
    )
    old.close()
    const kept = db.summarizeIssueTime(
      first.id,
      Date.parse("2026-12-21T18:00:00.000Z")
    )
    assert.equal(
      kept.days.find((day) => day.day === "2026-11-01")?.byUser.ada,
      600
    )

    db.startIssueTimer(second.id, "grace")
    db.setIssueStatus(second.id, "resolved", "ada")
    const afterResolve = db.listIssues(project.id, "grace").find((issue) => issue.id === second.id)
    assert.equal(afterResolve?.timeRunning, false)
    assert.equal(afterResolve?.status, "resolved")
    db.closeDatabase()
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("reports filter resolved issues and hide other people's time", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-reports-"))
  const file = join(dir, "reports.sqlite")
  try {
    db.openDatabase(file)
    const bug = db.listTypes().find((type) => type.name === "Bug")
    const change = db.listTypes().find((type) => type.name === "Change")
    const project = db.createProject("Line 3")
    const program = db.createProgram(project.id, "MainProgram")
    const routine = db.createRoutine(project.id, program.id, "AutoCycle")
    const issue = db.createIssue({
      projectId: project.id,
      name: "Seal fault",
      description: "",
      programId: program.id,
      routineId: routine.id,
      rung: "4",
      typeId: bug.id,
    })
    const other = db.createIssue({
      projectId: project.id,
      name: "Guard door",
      description: "",
      programId: null,
      routineId: null,
      rung: "",
      typeId: change.id,
    })
    const resolved = db.setIssueStatus(issue.id, "resolved", "ada")
    assert.equal(resolved.status, "resolved")
    const kept = db.updateIssue(
      issue.id,
      {
        projectId: project.id,
        name: "Seal fault",
        description: "Checked",
        programId: program.id,
        routineId: routine.id,
        rung: "4",
        typeId: bug.id,
        status: "resolved",
        priority: "medium",
        dueDate: null,
      },
      "bob"
    )
    assert.equal(kept.resolvedBy, "ada")
    db.setIssueStatus(other.id, "resolved", "bob")
    const reopened = db.setIssueStatus(other.id, "open", "bob")
    assert.equal(reopened.status, "open")
    db.closeDatabase()

    const raw = new DatabaseSync(file)
    const resolvedAt = raw
      .prepare("SELECT resolved_at, resolved_by FROM issues WHERE id = ?")
      .get(issue.id)
    assert.equal(typeof resolvedAt.resolved_at, "string")
    assert.equal(resolvedAt.resolved_by, "ada")
    const cleared = raw
      .prepare("SELECT resolved_at FROM issues WHERE id = ?")
      .get(other.id)
    assert.equal(cleared.resolved_at, null)
    raw.prepare("UPDATE issues SET resolved_at = ? WHERE id = ?").run(
      "2026-12-10T16:00:00.000Z",
      issue.id
    )
    raw.prepare("UPDATE issues SET resolved_at = NULL WHERE id = ?").run(issue.id)
    raw.close()

    db.openDatabase(file)
    const backfilled = new DatabaseSync(file)
    const filled = backfilled
      .prepare("SELECT resolved_at FROM issues WHERE id = ?")
      .get(issue.id)
    backfilled.close()
    assert.equal(typeof filled.resolved_at, "string")
    db.closeDatabase()

    const stamp = new DatabaseSync(file)
    stamp.prepare("UPDATE issues SET resolved_at = ? WHERE id = ?").run(
      "2026-12-10T16:00:00.000Z",
      issue.id
    )
    const insert = stamp.prepare(
      `INSERT INTO time_sessions (
         id, issue_id, project_id, issue_name, project_name, username, started_at, ended_at, seconds
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    insert.run(
      "ada-time",
      issue.id,
      project.id,
      "Seal fault",
      "Line 3",
      "ada",
      "2026-12-10T15:00:00.000Z",
      "2026-12-10T15:30:00.000Z",
      1800
    )
    insert.run(
      "bob-time",
      issue.id,
      project.id,
      "Seal fault",
      "Line 3",
      "bob",
      "2026-12-10T16:00:00.000Z",
      "2026-12-10T17:00:00.000Z",
      3600
    )
    stamp.close()

    db.openDatabase(file)
    const filters = {
      from: "12/01/2026",
      to: "12/15/2026",
      projectId: project.id,
      programId: program.id,
      routineId: routine.id,
      typeId: bug.id,
      usernames: [],
    }
    const mine = db.runReport(filters, "ada", false)
    assert.equal(mine.editor, false)
    assert.equal(mine.resolvedCount, 1)
    assert.equal(mine.resolved[0].name, "Seal fault")
    assert.equal(mine.resolved[0].totalSeconds, 5400)
    assert.equal(mine.ownSeconds, 1800)
    assert.equal(mine.totalSeconds, 5400)
    assert.equal(mine.timeByUser.length, 0)
    assert.equal(
      mine.timeLog.every((row) => row.username === "ada"),
      true
    )
    assert.equal(mine.timeByIssue[0].seconds, 1800)
    assert.equal(mine.timeByIssue[0].totalSeconds, 5400)
    assert.equal(db.reportOptions(false).users.length, 0)

    const editor = db.runReport({ ...filters, usernames: ["bob"] }, "ada", true)
    assert.equal(editor.editor, true)
    assert.equal(editor.resolvedCount, 0)
    assert.equal(editor.ownSeconds, 3600)
    assert.equal(editor.totalSeconds, 3600)
    assert.deepEqual(editor.timeByUser, [{ name: "bob", seconds: 3600 }])
    assert.equal(editor.timeLog[0].username, "bob")
    assert.equal(editor.timeByProject[0].seconds, 3600)

    const everyone = db.runReport(filters, "ada", true)
    assert.equal(everyone.resolvedCount, 1)
    assert.equal(everyone.ownSeconds, 5400)
    assert.equal(everyone.timeByUser.length, 2)
    assert.equal(
      everyone.timeByUser.every((row) => row.seconds === 1800 || row.seconds === 3600),
      true
    )
    assert.equal(everyone.timeByType[0].seconds, 5400)
    assert.equal(everyone.resolved[0].totalSeconds, 5400)

    db.closeDatabase()
    const extra = new DatabaseSync(file)
    extra.prepare(
      `INSERT INTO time_sessions (
         id, issue_id, project_id, issue_name, project_name, username, started_at, ended_at, seconds
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "ada-earlier",
      issue.id,
      project.id,
      "Seal fault",
      "Line 3",
      "ada",
      "2026-11-02T15:00:00.000Z",
      "2026-11-02T15:10:00.000Z",
      600
    )
    extra.close()
    db.openDatabase(file)
    const lifetime = db.runReport(filters, "ada", false)
    assert.equal(lifetime.resolved[0].totalSeconds, 6000)
    assert.equal(lifetime.totalSeconds, 5400)

    const outside = db.runReport(
      { ...filters, from: "12/11/2026", to: "12/12/2026" },
      "ada",
      true
    )
    assert.equal(outside.resolvedCount, 0)
    assert.equal(outside.totalSeconds, 0)

    const wrongType = db.runReport({ ...filters, typeId: change.id }, "ada", false)
    assert.equal(wrongType.resolvedCount, 0)
    assert.equal(wrongType.ownSeconds, 0)
    assert.equal(wrongType.totalSeconds, 0)
    db.closeDatabase()
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})
