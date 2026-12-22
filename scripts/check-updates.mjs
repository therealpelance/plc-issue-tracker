import assert from "node:assert/strict"
import { createRequire } from "node:module"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

const require = createRequire(import.meta.url)
const updates = require("../electron/updates.cjs")
const settings = require("../electron/settings.cjs")

test("version comparison uses the first three numbers", () => {
  assert.deepEqual(updates.parseVersion("1.10.0"), [1, 10, 0])
  assert.deepEqual(updates.parseVersion("1.1.0.0"), [1, 1, 0])
  assert.equal(updates.compareVersions([1, 10, 0], [1, 9, 0]), 1)
  assert.equal(updates.compareVersions([1, 1, 0], [1, 1, 0]), 0)
  assert.equal(updates.formatVersion([1, 2, 0]), "1.2.0")
})

test("the newest newer setup file is chosen", () => {
  const files = [
    { name: "notes.exe", filePath: "/share/notes.exe", versionText: "9.0.0" },
    {
      name: "IssueHub Setup 1.0.0.exe",
      filePath: "/share/IssueHub Setup 1.0.0.exe",
      versionText: "1.0.0",
    },
    {
      name: "IssueHub Setup 1.4.0.exe",
      filePath: "/share/IssueHub Setup 1.4.0.exe",
      versionText: "",
    },
    {
      name: "IssueHub Setup 9.0.0.exe",
      filePath: "/share/IssueHub Setup 9.0.0.exe",
      versionText: "1.2.0|1.2.0.0",
    },
  ]
  assert.deepEqual(updates.chooseUpdate("1.1.0", files), {
    version: "1.4.0",
    filePath: "/share/IssueHub Setup 1.4.0.exe",
  })
  assert.equal(updates.chooseUpdate("1.4.0", files), null)
})

test("a missing updates folder produces no offer", async () => {
  const offer = await updates.findUpdate("", "1.1.0")
  assert.equal(offer, null)
  const missing = await updates.findUpdate(
    path.join(os.tmpdir(), "issuehub-updates-missing"),
    "1.1.0"
  )
  assert.equal(missing, null)
})

test("the folder scan trusts the file version and falls back to the file name", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "issuehub-updates-"))
  try {
    fs.writeFileSync(path.join(folder, "IssueHub Setup 9.0.0.exe"), "")
    fs.writeFileSync(path.join(folder, "IssueHub Setup 3.0.0.exe"), "")
    fs.writeFileSync(path.join(folder, "readme.txt"), "")
    const offer = await updates.findUpdate(folder, "1.1.0", {
      readVersions: async () =>
        new Map([["IssueHub Setup 9.0.0.exe", "2.4.0|2.4.0.0"]]),
    })
    assert.equal(offer.version, "3.0.0")
    assert.equal(path.basename(offer.filePath), "IssueHub Setup 3.0.0.exe")
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})

test("update checks run immediately and then every hour", async () => {
  const calls = []
  let scheduled = null
  const stop = updates.startUpdateSchedule(
    () => {
      calls.push("run")
    },
    {
      setInterval(fn, ms) {
        scheduled = { fn, ms }
        return 1
      },
      clearInterval() {
        scheduled = null
      },
    }
  )
  await Promise.resolve()
  assert.deepEqual(calls, ["run"])
  assert.equal(scheduled.ms, updates.UPDATE_CHECK_INTERVAL_MS)
  assert.equal(updates.UPDATE_CHECK_INTERVAL_MS, 60 * 60 * 1000)
  scheduled.fn()
  await Promise.resolve()
  assert.deepEqual(calls, ["run", "run"])
  stop()
  assert.equal(scheduled, null)
})

test("a running check is not started again until it finishes", async () => {
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  let calls = 0
  let scheduled = null
  updates.startUpdateSchedule(
    () => {
      calls += 1
      return gate
    },
    {
      setInterval(fn, ms) {
        scheduled = { fn, ms }
        return { unref() {} }
      },
      clearInterval() {},
    }
  )
  await Promise.resolve()
  scheduled.fn()
  await Promise.resolve()
  assert.equal(calls, 1)
  release()
  await gate
  await Promise.resolve()
  scheduled.fn()
  await Promise.resolve()
  assert.equal(calls, 2)
})

test("only a setup file in the updates folder can be launched", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "issuehub-launch-"))
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "issuehub-launch-temp-"))
  try {
    const setup = path.join(folder, "IssueHub Setup 2.0.0.exe")
    fs.writeFileSync(setup, "")
    await assert.rejects(
      () => updates.launchInstaller(path.join(os.tmpdir(), "IssueHub Setup 2.0.0.exe"), folder, temp),
      /updates folder/
    )
    await assert.rejects(
      () => updates.launchInstaller(setup, folder, temp),
      /Could not start the setup program/
    )
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test("the updates folder is optional and must be a full path", () => {
  assert.equal(settings.normalizeUpdatesFolder(""), "")
  assert.equal(settings.normalizeUpdatesFolder("  "), "")
  assert.equal(
    settings.normalizeUpdatesFolder("\\\\fileserver\\plc\\updates\\"),
    "\\\\fileserver\\plc\\updates"
  )
  assert.throws(() => settings.normalizeUpdatesFolder("updates"), /full path/)
  assert.throws(
    () => settings.normalizeUpdatesFolder("https://files.example/updates"),
    /folder path/
  )
})

test("the installed notice appears once after a newer version is running", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "issuehub-notice-"))
  try {
    assert.equal(updates.pendingInstalledUpdate(folder, "1.1.0"), null)
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(folder, "update-notice.json"), "utf8")).version,
      "1.1.0"
    )
    updates.writeAcknowledgedVersion(folder, "1.0.0")
    assert.deepEqual(updates.pendingInstalledUpdate(folder, "1.1.0", ""), {
      version: "1.1.0",
      previousVersion: "1.0.0",
      changes: [],
    })
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(folder, "update-notice.json"), "utf8")).version,
      "1.0.0"
    )
    updates.writeAcknowledgedVersion(folder, "1.1.0")
    assert.equal(updates.pendingInstalledUpdate(folder, "1.1.0"), null)
    assert.equal(updates.pendingInstalledUpdate(folder, "1.0.0"), null)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})

test("a changelog written with leading # marks still lists those bullets", () => {
  const text = `
# One version number on its own line, then a hyphen for each change.
# This note is not a change.
# 1.2.1
# - Added a "My Claims" section to display only issues you've claimed
# 1.2.0
# - Added update prompts
`
  assert.deepEqual(updates.changesSince(text, "1.2.0", "1.2.1"), [
    {
      version: "1.2.1",
      items: [
        {
          text: 'Added a "My Claims" section to display only issues you\'ve claimed',
          indent: 0,
        },
      ],
    },
  ])
})

test("the changelog keeps the bullets between the old version and the new one", () => {
  const text = `
# comment
1.2.0
- Hourly update check
- Update notice lists these changes

1.1.0
* Priority and due dates

1.0.0
- First release
`
  assert.deepEqual(updates.changesSince(text, "1.0.0", "1.2.0"), [
    {
      version: "1.2.0",
      items: [
        { text: "Hourly update check", indent: 0 },
        { text: "Update notice lists these changes", indent: 0 },
      ],
    },
    {
      version: "1.1.0",
      items: [{ text: "Priority and due dates", indent: 0 }],
    },
  ])
  assert.deepEqual(updates.changesSince(text, "1.1.0", "1.2.0"), [
    {
      version: "1.2.0",
      items: [
        { text: "Hourly update check", indent: 0 },
        { text: "Update notice lists these changes", indent: 0 },
      ],
    },
  ])
})

test("an indented changelog line keeps its indent", () => {
  const text = `
1.3.2
- Added time tracking
\t- Click Start issue
    - Time adds up
`
  assert.deepEqual(updates.changesSince(text, "1.3.1", "1.3.2"), [
    {
      version: "1.3.2",
      items: [
        { text: "Added time tracking", indent: 0 },
        { text: "Click Start issue", indent: 4 },
        { text: "Time adds up", indent: 4 },
      ],
    },
  ])
})

test("settings keep the database path and the updates folder together", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "issuehub-settings-"))
  try {
    settings.saveSettings(folder, {
      databasePath: "\\\\fileserver\\plc\\issuehub.sqlite",
      updatesFolder: "\\\\fileserver\\plc\\updates",
    })
    assert.deepEqual(settings.loadSettings(folder), {
      databasePath: "\\\\fileserver\\plc\\issuehub.sqlite",
      updatesFolder: "\\\\fileserver\\plc\\updates",
    })
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
