import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"

const require = createRequire(import.meta.url)
const { parseL5xNames } = require("../electron/l5x.cjs")
const db = require("../electron/db.cjs")
const logix = require("../electron/logix-import.cjs")

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<RSLogix5000Content>
  <Controller>
    <Programs>
      <Program Name="MainProgram">
        <Routines>
          <Routine Name="MainRoutine" Type="RLL"/>
          <Routine Name="Fault" Type="RLL"/>
        </Routines>
      </Program>
      <Program Name="Alarm &amp; Status">
        <Routines>
          <Routine Name="AlarmRoutine"/>
          <Routine Name="MainRoutine"/>
        </Routines>
      </Program>
    </Programs>
    <AddOnInstructionDefinitions>
      <AddOnInstructionDefinition Name="Motor">
        <Routines>
          <Routine Name="Logic"/>
        </Routines>
      </AddOnInstructionDefinition>
    </AddOnInstructionDefinitions>
  </Controller>
</RSLogix5000Content>`

test("an L5X export yields program and routine names, not add-on instruction logic", () => {
  const names = parseL5xNames(SAMPLE)
  assert.deepEqual(names.programs, ["MainProgram", "Alarm & Status"])
  assert.deepEqual(names.routines, [
    { program: "MainProgram", name: "MainRoutine" },
    { program: "MainProgram", name: "Fault" },
    { program: "Alarm & Status", name: "AlarmRoutine" },
    { program: "Alarm & Status", name: "MainRoutine" },
  ])
})

test("a project remembers its ACD path and gains imported names once", () => {
  db.openDatabase(":memory:")
  try {
    const project = db.createProject("Line 3")
    assert.equal(project.acdPath, "")
    const saved = db.setProjectAcd(project.id, "C:\\plc\\Line 3.ACD")
    assert.equal(saved.acdPath, "C:\\plc\\Line 3.ACD")
    assert.throws(() => db.setProjectAcd(project.id, "C:\\plc\\notes.txt"), /\.ACD/)
    const first = db.importProjectNames(project.id, parseL5xNames(SAMPLE))
    assert.equal(first.programsAdded, 2)
    assert.equal(first.routinesAdded, 4)
    const imported = db.listRoutines(project.id)
    assert.equal(
      imported.filter((item) => item.name === "MainRoutine").length,
      2
    )
    assert.equal(
      imported.find((item) => item.name === "Fault")?.programName,
      "MainProgram"
    )
    assert.deepEqual(
      db.listPrograms(project.id).map((item) => item.name),
      ["Alarm & Status", "MainProgram"]
    )
    const again = db.importProjectNames(project.id, parseL5xNames(SAMPLE))
    assert.equal(again.programsAdded, 0)
    assert.equal(again.routinesAdded, 0)
    assert.equal(db.listPrograms(project.id).length, 2)
    const cleared = db.setProjectAcd(project.id, "  ")
    assert.equal(cleared.acdPath, "")
  } finally {
    db.closeDatabase()
  }
})

test("the installed helper path is outside the app archive", () => {
  const packed = "C:\\Program Files\\IssueHub\\resources\\app.asar\\electron\\logix_import.py"
  const unpacked = logix.unpackScript(packed)
  assert.equal(
    unpacked,
    "C:\\Program Files\\IssueHub\\resources\\app.asar.unpacked\\electron\\logix_import.py"
  )
  assert.equal(unpacked.includes("\\app.asar\\"), false)
  assert.equal(
    logix.unpackScript(
      "/opt/IssueHub/resources/app.asar/electron/logix_import.py"
    ),
    "/opt/IssueHub/resources/app.asar.unpacked/electron/logix_import.py"
  )
})

test("import refuses to run the SDK anywhere but Windows", () => {
  if (process.platform === "win32") return
  assert.throws(
    () => logix.readPrograms("C:\\plc\\Line 3.ACD"),
    /requires Windows/
  )
})
