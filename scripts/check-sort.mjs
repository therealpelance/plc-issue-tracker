import assert from "node:assert/strict"
import test from "node:test"
import { sortIssues } from "../src/lib/sort-issues.ts"

function issue(partial) {
  return {
    id: partial.id,
    projectId: "project",
    name: partial.name,
    description: "",
    programId: partial.programName ? "program" : null,
    programName: partial.programName ?? null,
    routineId: partial.routineName ? "routine" : null,
    routineName: partial.routineName ?? null,
    rung: partial.rung ?? "",
    typeId: partial.typeName ?? "type",
    typeName: partial.typeName ?? null,
    status: partial.status ?? "open",
    createdAt: partial.updatedAt ?? "2026-12-09T12:00:00.000Z",
    updatedAt: partial.updatedAt ?? "2026-12-09T12:00:00.000Z",
  }
}

test("issues sort by type, program, routine, rung, and status", () => {
  const issues = [
    issue({
      id: "b",
      name: "Brake",
      typeName: "Change",
      programName: "Main",
      routineName: "Auto",
      rung: "14",
      status: "resolved",
      updatedAt: "2026-12-09T15:00:00.000Z",
    }),
    issue({
      id: "a",
      name: "Alarm",
      typeName: "Bug",
      programName: null,
      routineName: "Manual",
      rung: "2",
      status: "open",
      updatedAt: "2026-12-09T16:00:00.000Z",
    }),
    issue({
      id: "c",
      name: "Cap",
      typeName: "New feature",
      programName: "Aux",
      routineName: null,
      rung: "",
      status: "open",
      updatedAt: "2026-12-09T14:00:00.000Z",
    }),
  ]

  assert.deepEqual(
    sortIssues(issues, "type", true).map((item) => item.typeName),
    ["Bug", "Change", "New feature"]
  )
  assert.deepEqual(
    sortIssues(issues, "type", false).map((item) => item.typeName),
    ["New feature", "Change", "Bug"]
  )
  assert.deepEqual(
    sortIssues(issues, "program", true).map((item) => item.programName),
    ["Aux", "Main", null]
  )
  assert.deepEqual(
    sortIssues(issues, "program", false).map((item) => item.programName),
    ["Main", "Aux", null]
  )
  assert.deepEqual(
    sortIssues(issues, "routine", true).map((item) => item.routineName),
    ["Auto", "Manual", null]
  )
  assert.deepEqual(
    sortIssues(issues, "rung", true).map((item) => item.rung),
    ["2", "14", ""]
  )
  assert.deepEqual(
    sortIssues(issues, "rung", false).map((item) => item.rung),
    ["14", "2", ""]
  )
  assert.deepEqual(
    sortIssues(issues, "status", true).map((item) => item.status),
    ["open", "open", "resolved"]
  )
  assert.deepEqual(
    sortIssues(issues, "status", false).map((item) => item.id),
    ["b", "a", "c"]
  )
  assert.deepEqual(
    sortIssues(issues, "recent", false).map((item) => item.id),
    ["a", "b", "c"]
  )
})
