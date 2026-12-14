import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const db = require("../electron/db.cjs")
const root = fileURLToPath(new URL("..", import.meta.url))
const cli = join(root, "cli", "issuehub.mjs")

function run(args) {
  return spawnSync(
    process.execPath,
    ["--experimental-sqlite", "--disable-warning=ExperimentalWarning", cli, ...args],
    { cwd: root, encoding: "utf8" }
  )
}

test("the cli adds records and lists the issues on a project", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-cli-"))
  const file = join(dir, "issuehub.sqlite")
  try {
    const help = run(["--help"])
    assert.equal(help.status, 0)
    assert.match(help.stdout, /add project/)

    const missing = run(["add", "project", "Line 3"])
    assert.equal(missing.status, 1)
    assert.match(missing.stderr, /--database/)

    const project = run(["--database", file, "add", "project", "Line 3 Packer"])
    assert.equal(project.status, 0, project.stderr)
    assert.match(project.stdout, /Added project "Line 3 Packer"/)

    const program = run([
      "--database",
      file,
      "add",
      "program",
      "--project",
      "line 3 packer",
      "MainProgram",
    ])
    assert.equal(program.status, 0, program.stderr)
    assert.match(program.stdout, /Added program "MainProgram"/)

    const routine = run([
      "--database",
      file,
      "add",
      "routine",
      "--project",
      "Line 3 Packer",
      "--program",
      "MainProgram",
      "AutoCycle",
    ])
    assert.equal(routine.status, 0, routine.stderr)

    const duplicate = run([
      "--database",
      file,
      "add",
      "program",
      "--project",
      "Line 3 Packer",
      "mainprogram",
    ])
    assert.equal(duplicate.status, 1)
    assert.match(duplicate.stderr, /already on this project/)

    const issue = run([
      "--database",
      file,
      "add",
      "issue",
      "--project",
      "Line 3 Packer",
      "--name",
      "Conveyor will not restart",
      "--description",
      "After an e-stop, rung never seals in.",
      "--program",
      "MainProgram",
      "--routine",
      "AutoCycle",
      "--rung",
      "14",
      "--type",
      "bug",
      "--priority",
      "High",
      "--due",
      "12/09/2026",
    ])
    assert.equal(issue.status, 0, issue.stderr)
    assert.match(issue.stdout, /Added issue "Conveyor will not restart"/)

    const listed = run([
      "--database",
      file,
      "list",
      "issues",
      "--project",
      "Line 3 Packer",
    ])
    assert.equal(listed.status, 0, listed.stderr)
    assert.match(listed.stdout, /1 issue on "Line 3 Packer"/)
    assert.match(listed.stdout, /Conveyor will not restart/)
    assert.match(
      listed.stdout,
      /open · Bug · High · MainProgram · AutoCycle · rung 14 · due 12\/09\/2026/
    )

    const emptyProject = run(["--database", file, "add", "project", "Empty line"])
    assert.equal(emptyProject.status, 0, emptyProject.stderr)
    const empty = run(["--database", file, "list", "issues", "--project", "Empty line"])
    assert.equal(empty.status, 0, empty.stderr)
    assert.match(empty.stdout, /No issues on "Empty line"/)

    const programs = run([
      "--database",
      file,
      "list",
      "programs",
      "--project",
      "Line 3 Packer",
    ])
    assert.equal(programs.status, 0, programs.stderr)
    assert.match(programs.stdout, /1 program on "Line 3 Packer"/)
    assert.match(programs.stdout, /MainProgram/)
    const routines = run([
      "--database",
      file,
      "list",
      "routines",
      "--project",
      "Line 3 Packer",
    ])
    assert.equal(routines.status, 0, routines.stderr)
    assert.match(routines.stdout, /1 routine on "Line 3 Packer"/)
    assert.match(routines.stdout, /AutoCycle/)
    assert.match(routines.stdout, /program: MainProgram/)
    const noPrograms = run([
      "--database",
      file,
      "list",
      "programs",
      "--project",
      "Empty line",
    ])
    assert.equal(noPrograms.status, 0, noPrograms.stderr)
    assert.match(noPrograms.stdout, /No programs on "Empty line"/)
    const noRoutines = run([
      "--database",
      file,
      "list",
      "routines",
      "--project",
      "Empty line",
    ])
    assert.equal(noRoutines.status, 0, noRoutines.stderr)
    assert.match(noRoutines.stdout, /No routines on "Empty line"/)

    const noProject = run(["--database", file, "list", "issues"])
    assert.equal(noProject.status, 1)
    assert.match(noProject.stderr, /--project/)

    const unknown = run([
      "--database",
      file,
      "add",
      "issue",
      "--project",
      "Line 3 Packer",
      "--name",
      "Missing program",
      "--program",
      "NotThere",
    ])
    assert.equal(unknown.status, 1)
    assert.match(unknown.stderr, /No program named "NotThere"/)

    db.openDatabase(file)
    const saved = db.listProjects().find((item) => item.name === "Line 3 Packer")
    const issues = db.listIssues(saved.id)
    assert.equal(issues.length, 1)
    assert.equal(issues[0].programName, "MainProgram")
    assert.equal(issues[0].routineName, "AutoCycle")
    assert.equal(issues[0].rung, "14")
    assert.equal(issues[0].typeName, "Bug")
    assert.equal(issues[0].priority, "high")
    assert.equal(issues[0].dueDate, "2026-12-09")
    assert.equal(issues[0].status, "open")
    db.closeDatabase()
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("list issues neither creates nor migrates or seeds the database", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-cli-readonly-"))
  const file = join(dir, "issuehub.sqlite")
  const list = (name) => run(["--database", file, "list", "issues", "--project", name])
  try {
    const missing = list("Test Line")
    assert.equal(missing.status, 1, missing.stderr)
    assert.deepEqual(readdirSync(dir), [])

    const fixture = db.openDatabase(file)
    db.createProject("Test Line")
    // These changes leave the fixture readable but expose any accidental migrate or seed call.
    fixture.exec("DROP INDEX issues_project_idx; DELETE FROM issue_types")
    db.closeDatabase()
    const before = readFileSync(file)

    const empty = list("test line")
    assert.equal(empty.status, 0, empty.stderr)
    assert.equal(empty.stdout.trim(), 'No issues on "Test Line".')
    const programs = run(["--database", file, "list", "programs", "--project", "test line"])
    assert.equal(programs.status, 0, programs.stderr)
    assert.equal(programs.stdout.trim(), 'No programs on "Test Line".')
    const routines = run(["--database", file, "list", "routines", "--project", "test line"])
    assert.equal(routines.status, 0, routines.stderr)
    assert.equal(routines.stdout.trim(), 'No routines on "Test Line".')
    const unknown = list("Unknown Line")
    assert.equal(unknown.status, 1, unknown.stderr)
    assert.match(unknown.stderr, /No project named "Unknown Line"/)
    assert.deepEqual(readFileSync(file), before)
    assert.deepEqual(readdirSync(dir), ["issuehub.sqlite"])

    // A schema that requires an upgrade must fail closed rather than upgrade itself.
    db.openDatabase(file).exec("ALTER TABLE projects DROP COLUMN folder_id")
    db.closeDatabase()
    const legacy = readFileSync(file)
    const incompatible = list("Test Line")
    assert.equal(incompatible.status, 1, incompatible.stderr)
    assert.match(incompatible.stderr, /folder_id/)
    assert.deepEqual(readFileSync(file), legacy)
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})
