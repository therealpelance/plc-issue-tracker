const { spawn } = require("node:child_process")
const fs = require("node:fs")
const path = require("node:path")

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000
const SETUP_NAME = /^IssueHub Setup.*\.exe$/i

function parseVersion(value) {
  if (typeof value !== "string") return null
  const match = value.match(/(\d+)\.(\d+)\.(\d+)/)
  if (!match) return null
  const parts = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (parts.some((part) => !Number.isSafeInteger(part))) return null
  return parts
}

function formatVersion(parts) {
  return `${parts[0]}.${parts[1]}.${parts[2]}`
}

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1
  }
  return 0
}

function isSetupFileName(name) {
  return SETUP_NAME.test(path.basename(name))
}

function chooseUpdate(currentText, files) {
  const current = parseVersion(currentText)
  if (!current) return null
  let best = null
  for (const file of files) {
    if (!file || !isSetupFileName(file.name)) continue
    const version = parseVersion(file.versionText) ?? parseVersion(file.name)
    if (!version || compareVersions(version, current) <= 0) continue
    if (!best || compareVersions(version, best.parts) > 0) {
      best = { parts: version, file }
    }
  }
  if (!best) return null
  return {
    version: formatVersion(best.parts),
    filePath: best.file.filePath,
  }
}

function powershellLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`
}

function readWindowsVersions(filePaths) {
  if (process.platform !== "win32" || filePaths.length === 0) {
    return Promise.resolve(new Map())
  }
  const command = [
    `$paths = @(${filePaths.map(powershellLiteral).join(",")})`,
    "foreach ($p in $paths) {",
    "  $item = Get-Item -LiteralPath $p",
    "  $info = $item.VersionInfo",
    "  Write-Output ($item.Name + '|' + $info.ProductVersion + '|' + $info.FileVersion)",
    "}",
  ].join(" ")
  return new Promise((resolve) => {
    let stdout = ""
    let settled = false
    const finish = (versions) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(versions)
    }
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", command],
      { windowsHide: true }
    )
    const timer = setTimeout(() => {
      child.kill()
      finish(new Map())
    }, 20000)
    child.stdout?.on("data", (chunk) => {
      stdout += chunk
    })
    child.on("error", () => finish(new Map()))
    child.on("close", () => {
      const versions = new Map()
      for (const line of stdout.split(/\r?\n/)) {
        const [name, product, file] = line.split("|")
        if (!name) continue
        versions.set(name.trim(), `${product ?? ""}|${file ?? ""}`)
      }
      finish(versions)
    })
  })
}

async function findUpdate(folder, currentVersion, options = {}) {
  if (!folder) return null
  const exists = options.exists ?? fs.existsSync
  const listDir = options.listDir ?? ((dir) => fs.readdirSync(dir, { withFileTypes: true }))
  const readVersions = options.readVersions ?? readWindowsVersions
  if (!exists(folder)) return null
  let entries
  try {
    entries = listDir(folder)
  } catch {
    return null
  }
  const files = []
  for (const entry of entries) {
    const name = typeof entry === "string" ? entry : entry.name
    const isFile = typeof entry === "string" ? true : entry.isFile()
    if (!isFile || !isSetupFileName(name)) continue
    files.push({ name, filePath: path.join(folder, name) })
  }
  let versions = new Map()
  try {
    versions = await readVersions(files.map((file) => file.filePath))
  } catch {
    versions = new Map()
  }
  return chooseUpdate(
    currentVersion,
    files.map((file) => ({
      ...file,
      versionText: versions.get(file.name) ?? versions.get(file.filePath) ?? "",
    }))
  )
}

function sameDirectory(filePath, folder) {
  const parent = path.resolve(path.dirname(filePath))
  const root = path.resolve(folder)
  if (process.platform === "win32") return parent.toLowerCase() === root.toLowerCase()
  return parent === root
}

function isUnc(filePath) {
  return filePath.startsWith("\\\\") || filePath.startsWith("//")
}

function assertSetupFile(filePath, folder) {
  if (typeof filePath !== "string" || typeof folder !== "string" || !folder) {
    throw new Error("The updates folder is not set.")
  }
  if (!isSetupFileName(filePath)) {
    throw new Error("That file is not an IssueHub setup program.")
  }
  const resolved = path.resolve(filePath)
  if (!sameDirectory(resolved, folder)) {
    throw new Error("The setup program has to stay in the updates folder.")
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error("The setup program is no longer in that folder.")
  }
  return resolved
}

async function copySetup(source, tempRoot) {
  const destinationDir = path.join(tempRoot, "IssueHub-update")
  const destination = path.join(destinationDir, path.basename(source))
  try {
    await fs.promises.mkdir(destinationDir, { recursive: true })
    await fs.promises.copyFile(source, destination)
  } catch {
    throw new Error("Could not copy the setup program off the shared folder.")
  }
  return destination
}

function startDetached(filePath) {
  return new Promise((resolve, reject) => {
    const child = spawn(filePath, [], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    })
    child.once("error", reject)
    child.once("spawn", () => {
      child.unref()
      resolve()
    })
  })
}

async function launchInstaller(filePath, folder, tempRoot) {
  const source = assertSetupFile(filePath, folder)
  const copyFirst = isUnc(source)
  const first = copyFirst ? await copySetup(source, tempRoot) : source
  try {
    await startDetached(first)
  } catch {
    if (copyFirst) {
      throw new Error("Could not start the setup program.")
    }
    try {
      const copy = await copySetup(source, tempRoot)
      await startDetached(copy)
    } catch (copyError) {
      if (copyError instanceof Error && /copy the setup program/.test(copyError.message)) {
        throw copyError
      }
      throw new Error("Could not start the setup program.")
    }
  }
}

function noticePath(userDir) {
  return path.join(userDir, "update-notice.json")
}

function readAcknowledgedVersion(userDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(noticePath(userDir), "utf8"))
    const parts = parseVersion(parsed && parsed.version)
    return parts ? formatVersion(parts) : null
  } catch {
    return null
  }
}

function writeAcknowledgedVersion(userDir, version) {
  const parts = parseVersion(version)
  if (!parts) return
  fs.mkdirSync(userDir, { recursive: true })
  const file = noticePath(userDir)
  fs.writeFileSync(file, JSON.stringify({ version: formatVersion(parts) }))
  try {
    fs.chmodSync(file, 0o600)
  } catch {
    // Windows may refuse the Unix mode. The file still stays in the user profile.
  }
}

function indentWidth(prefix) {
  let width = 0
  for (const character of prefix) width += character === "\t" ? 4 : 1
  return width
}

function parseChangelog(text) {
  const sections = []
  let current = null
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const leading = raw.match(/^[ \t]*/)?.[0] ?? ""
    const indent = indentWidth(leading)
    const line = raw.trim()
    if (!line) continue
    const content = line.replace(/^#+\s*/, "")
    if (!content) continue
    const heading = content.match(/^v?(\d+\.\d+\.\d+)$/i)
    if (heading) {
      const parts = parseVersion(heading[1])
      current = { version: formatVersion(parts), items: [] }
      sections.push(current)
      continue
    }
    if (!current) continue
    const bullet = line.startsWith("#") ? content.match(/^[-*]\s+(.+)$/) : null
    if (line.startsWith("#")) {
      if (bullet && bullet[1].trim()) {
        current.items.push({ text: bullet[1].trim(), indent })
      }
      continue
    }
    const item = content.replace(/^[-*]\s+/, "").trim()
    if (item) current.items.push({ text: item, indent })
  }
  return sections
}

function changesSince(text, previousText, currentText) {
  const previous = parseVersion(previousText)
  const current = parseVersion(currentText)
  if (!previous || !current) return []
  return parseChangelog(text)
    .filter((section) => {
      const parts = parseVersion(section.version)
      return (
        parts &&
        section.items.length > 0 &&
        compareVersions(parts, previous) > 0 &&
        compareVersions(parts, current) <= 0
      )
    })
    .sort((left, right) =>
      compareVersions(parseVersion(right.version), parseVersion(left.version))
    )
}

function readChangelog() {
  try {
    return fs.readFileSync(path.join(__dirname, "changelog.txt"), "utf8")
  } catch {
    return ""
  }
}

function pendingInstalledUpdate(userDir, currentText, changelogText = readChangelog()) {
  const current = parseVersion(currentText)
  if (!current) return null
  const previousText = readAcknowledgedVersion(userDir)
  if (!previousText) {
    writeAcknowledgedVersion(userDir, currentText)
    return null
  }
  const previous = parseVersion(previousText)
  if (!previous || compareVersions(current, previous) <= 0) return null
  return {
    version: formatVersion(current),
    previousVersion: formatVersion(previous),
    changes: changesSince(changelogText, previousText, formatVersion(current)),
  }
}

function startUpdateSchedule(run, timers = global, intervalMs = UPDATE_CHECK_INTERVAL_MS) {
  let stopped = false
  let running = false
  async function tick() {
    if (stopped || running) return
    running = true
    try {
      await run()
    } catch (error) {
      console.error(error)
    } finally {
      running = false
    }
  }
  void tick()
  const timer = timers.setInterval(() => {
    void tick()
  }, intervalMs)
  if (timer && typeof timer.unref === "function") timer.unref()
  return () => {
    stopped = true
    timers.clearInterval(timer)
  }
}

module.exports = {
  UPDATE_CHECK_INTERVAL_MS,
  parseVersion,
  compareVersions,
  formatVersion,
  isSetupFileName,
  chooseUpdate,
  findUpdate,
  isUnc,
  assertSetupFile,
  launchInstaller,
  parseChangelog,
  changesSince,
  pendingInstalledUpdate,
  writeAcknowledgedVersion,
  startUpdateSchedule,
}
