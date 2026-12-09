const fs = require("node:fs")
const path = require("node:path")

const DEFAULT_PORT = 47421

function emptySettings(dataFile) {
  return {
    serverUrl: "",
    token: "",
    host: {
      enabled: false,
      dataFile,
      port: DEFAULT_PORT,
      token: "",
    },
  }
}

function cleanToken(value) {
  const token = typeof value === "string" ? value.trim() : ""
  if (token.length > 200) {
    throw new Error("The access key must be 200 characters or fewer.")
  }
  if (/[\r\n]/.test(token)) {
    throw new Error("The access key cannot contain a line break.")
  }
  return token
}

function normalizeServerUrl(value) {
  const raw = typeof value === "string" ? value.trim() : ""
  if (!raw) throw new Error("Enter the database server address.")
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error(
      "Enter the database server address, such as http://plc-server:47421."
    )
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The database address must start with http:// or https://.")
  }
  if (url.username || url.password) {
    throw new Error("Put the access key in its own field, not in the address.")
  }
  if (url.search || url.hash || (url.pathname && url.pathname !== "/")) {
    throw new Error("The address should be the server only, without a path.")
  }
  if (!url.hostname) {
    throw new Error("Enter the computer name or address of the database server.")
  }
  url.pathname = ""
  url.search = ""
  url.hash = ""
  return url.toString().replace(/\/$/, "")
}

function normalizePort(value) {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("The port must be a number from 1 to 65535.")
  }
  return port
}

function normalizeDataFile(value) {
  const file = typeof value === "string" ? value.trim() : ""
  if (!file || !path.isAbsolute(file)) {
    throw new Error("Choose a database file on this computer.")
  }
  if (file.includes("://")) {
    throw new Error("Choose a file on this computer, not a web address.")
  }
  return file
}

function settingsPath(userDir) {
  return path.join(userDir, "connection.json")
}

function loadSettings(userDir, dataFile) {
  const fallback = emptySettings(dataFile)
  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(settingsPath(userDir), "utf8"))
  } catch {
    return fallback
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback
  const host = parsed.host && typeof parsed.host === "object" ? parsed.host : {}
  try {
    return {
      serverUrl: parsed.serverUrl ? normalizeServerUrl(parsed.serverUrl) : "",
      token: cleanToken(parsed.token),
      host: {
        enabled: host.enabled === true,
        dataFile: host.dataFile ? normalizeDataFile(host.dataFile) : dataFile,
        port: host.port === undefined ? DEFAULT_PORT : normalizePort(host.port),
        token: cleanToken(host.token),
      },
    }
  } catch {
    return fallback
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
  DEFAULT_PORT,
  cleanToken,
  normalizeServerUrl,
  normalizePort,
  normalizeDataFile,
  loadSettings,
  saveSettings,
}
