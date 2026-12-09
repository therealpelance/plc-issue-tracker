const fs = require("node:fs")
const path = require("node:path")

function emptySettings() {
  return { databasePath: "" }
}

function normalizeDatabasePath(value) {
  const file = typeof value === "string" ? value.trim() : ""
  if (!file) {
    throw new Error("Enter the path to the database file in the shared folder.")
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(file)) {
    throw new Error(
      "Enter the file path, not a web address. For example, \\\\fileserver\\plc\\issuehub.sqlite"
    )
  }
  const unc = file.startsWith("\\\\") || file.startsWith("//")
  if (!unc && !path.isAbsolute(file)) {
    throw new Error(
      "Enter the full path to the database file, such as \\\\fileserver\\plc\\issuehub.sqlite"
    )
  }
  return file
}

function settingsPath(userDir) {
  return path.join(userDir, "connection.json")
}

function loadSettings(userDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(settingsPath(userDir), "utf8"))
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return emptySettings()
    }
    if (!parsed.databasePath) return emptySettings()
    return { databasePath: normalizeDatabasePath(parsed.databasePath) }
  } catch {
    return emptySettings()
  }
}

function saveSettings(userDir, settings) {
  fs.mkdirSync(userDir, { recursive: true })
  const file = settingsPath(userDir)
  fs.writeFileSync(file, JSON.stringify(settings, null, 2))
  try {
    fs.chmodSync(file, 0o600)
  } catch {
    // Windows may refuse the Unix mode. The file still stays in the user profile.
  }
}

module.exports = {
  normalizeDatabasePath,
  loadSettings,
  saveSettings,
}
