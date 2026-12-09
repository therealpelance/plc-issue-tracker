import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { DatabaseSync } from "node:sqlite"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const db = require("../electron/db.cjs")

test("two clients can use one database file without a server", () => {
  const dir = mkdtempSync(join(tmpdir(), "rungbook-share-"))
  const file = join(dir, "rungbook.sqlite")
  try {
    db.openDatabase(file)
    const other = new DatabaseSync(file)
    other.exec("PRAGMA busy_timeout = 10000")
    const mode = other.prepare("PRAGMA journal_mode").get()
    assert.equal(mode.journal_mode, "delete")

    const now = new Date().toISOString()
    other
      .prepare(
        "INSERT INTO projects (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)"
      )
      .run(randomUUID(), "From another computer", now, now)

    assert.equal(
      db.listProjects().some((project) => project.name === "From another computer"),
      true
    )
    other.close()
    db.closeDatabase()

    db.openDatabase(file)
    assert.equal(
      db.listProjects().some((project) => project.name === "From another computer"),
      true
    )
  } finally {
    db.closeDatabase()
    rmSync(dir, { recursive: true, force: true })
  }
})
