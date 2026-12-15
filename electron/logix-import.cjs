const { spawn } = require("node:child_process")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { randomUUID } = require("node:crypto")
const { AppError } = require("./db.cjs")
const { parseL5xNames } = require("./l5x.cjs")

const EXPORT_LIMIT = 64 * 1024 * 1024
const TIMEOUT_MS = 5 * 60 * 1000

function unpackScript(filePath) {
  return String(filePath)
    .replaceAll("/app.asar/", "/app.asar.unpacked/")
    .replaceAll("\\app.asar\\", "\\app.asar.unpacked\\")
}

function scriptForPython() {
  const beside = path.join(__dirname, "logix_import.py")
  const unpacked = unpackScript(beside)
  if (unpacked !== beside) {
    if (fs.existsSync(unpacked)) return unpacked
    // Python cannot read a file that is still inside the app archive.
    const dest = path.join(os.tmpdir(), "issuehub-logix_import.py")
    fs.copyFileSync(beside, dest)
    return dest
  }
  return beside
}

function pythonCandidates() {
  if (process.platform === "win32") {
    return [
      ["py", ["-3.12"]],
      ["py", ["-3"]],
      ["python", []],
      ["python3", []],
    ]
  }
  return []
}

function readPrograms(acdPath) {
  if (process.platform !== "win32") {
    throw new AppError(
      "Importing a Logix project requires Windows with Studio 5000 and the Logix Designer SDK installed on this computer."
    )
  }
  if (!fs.existsSync(acdPath)) {
    throw new AppError("That .ACD file was not found. Check the path and try again.")
  }
  return readProgramsFrom(acdPath)
}

async function readProgramsFrom(acdPath) {
  const dest = path.join(os.tmpdir(), `issuehub-${randomUUID()}.L5X`)
  const script = scriptForPython()
  let missingSdk = null
  try {
    for (const [command, prefix] of pythonCandidates()) {
      const result = await run(command, [...prefix, script, acdPath, dest])
      if (result.code === "ENOENT") continue
      if (result.code === 2) {
        missingSdk = result.stderr
        continue
      }
      if (result.code === "TIMEOUT") {
        throw new AppError(
          "The Logix project took too long to open. Close it in Studio 5000 and try again."
        )
      }
      if (result.code !== 0) {
        throw new AppError(result.stderr || "Could not read that Logix project.")
      }
      return namesFromExport(dest)
    }
  } finally {
    try {
      fs.rmSync(dest, { force: true })
    } catch {
      // The export is only a temporary copy of the names.
    }
  }
  throw new AppError(
    missingSdk ||
      "Python 3.12 or newer was not found. The Logix Designer SDK uses Python."
  )
}

function namesFromExport(dest) {
  if (!fs.existsSync(dest)) {
    throw new AppError("The Logix project exported no program data.")
  }
  const size = fs.statSync(dest).size
  if (size > EXPORT_LIMIT) {
    throw new AppError("That Logix export is too large to read program names from.")
  }
  return parseL5xNames(fs.readFileSync(dest, "utf8"))
}

function run(command, args) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(command, args, {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      })
    } catch (error) {
      resolve({
        code: error && error.code === "ENOENT" ? "ENOENT" : "ERROR",
        stderr: error instanceof Error ? error.message : "Could not start Python.",
      })
      return
    }
    let stderr = ""
    const timer = setTimeout(() => {
      child.kill()
      resolve({ code: "TIMEOUT", stderr: stderr.trim() })
    }, TIMEOUT_MS)
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8")
      if (stderr.length > 8000) stderr = stderr.slice(-8000)
    })
    child.stdout.on("data", () => {
      // The SDK logger may write progress. The export file holds the names.
    })
    child.on("error", (error) => {
      clearTimeout(timer)
      resolve({
        code: error && error.code === "ENOENT" ? "ENOENT" : "ERROR",
        stderr: error instanceof Error ? error.message : "Could not start Python.",
      })
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      resolve({ code, stderr: lastLine(stderr) })
    })
  })
}

function lastLine(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  return lines.at(-1) ?? ""
}

module.exports = { readPrograms, unpackScript }
