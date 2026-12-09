import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const db = require("../electron/db.cjs")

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
    const routine = db.createRoutine(packer.id, "AutoCycle")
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
    assert.equal(db.listFolders().length, 0)
    const kept = db.listProjects().find((project) => project.id === line.id)
    assert.equal(kept.folderId, null)
    assert.equal(kept.name, "Line 3")
    assert.throws(() => db.moveProject(line.id, folder.id), /not found/)
  } finally {
    db.closeDatabase()
  }
})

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
