import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const editors = require("../electron/editors.cjs")

test("editor notes are ignored and account names are compared without a domain", () => {
  const names = editors.parseEditors(`
# People who can edit users
# ada

DOMAIN\\Grace
  ada
ADA
`)
  assert.deepEqual(names, ["Grace", "ada"])
  assert.equal(editors.allowsEdit("grace", names), true)
  assert.equal(editors.allowsEdit("DOMAIN\\\\ada", names), true)
  assert.equal(editors.allowsEdit("someone", names), false)
  assert.equal(editors.allowsEdit("", names), false)
})

test("a missing editors file allows nobody, and a new file is only the notes", () => {
  const dir = mkdtempSync(join(tmpdir(), "issuehub-editors-"))
  const database = join(dir, "issuehub.sqlite")
  const file = editors.editorsFile(database)
  try {
    assert.equal(file, join(dir, "issuehub-user-editors.txt"))
    assert.deepEqual(editors.readEditors(file), [])
    assert.equal(editors.allowsEdit("ada", editors.readEditors(file)), false)
    editors.ensureFile(file)
    editors.ensureFile(file)
    const text = readFileSync(file, "utf8")
    assert.match(text, /one account name/i)
    assert.deepEqual(editors.parseEditors(text), [])
    writeFileSync(file, "jsmith\n", "utf8")
    editors.ensureFile(file)
    assert.equal(readFileSync(file, "utf8"), "jsmith\n")
    assert.deepEqual(editors.readEditors(file), ["jsmith"])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
