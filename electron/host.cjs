const { spawn } = require("node:child_process")
const fs = require("node:fs")
const http = require("node:http")
const os = require("node:os")
const path = require("node:path")

function shareUrls(port) {
  const urls = []
  const nets = os.networkInterfaces()
  for (const entries of Object.values(nets)) {
    for (const entry of entries || []) {
      const family = entry.family
      const ipv4 = family === "IPv4" || family === 4
      if (!ipv4 || entry.internal) continue
      urls.push(`http://${entry.address}:${port}`)
    }
  }
  return urls
}

function readHealth(port) {
  return new Promise((resolve) => {
    const request = http.get(
      {
        hostname: "127.0.0.1",
        port,
        path: "/api/health",
        timeout: 1200,
      },
      (response) => {
        const chunks = []
        response.on("data", (chunk) => chunks.push(chunk))
        response.on("end", () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString("utf8"))
            if (response.statusCode === 200 && body && body.ok === true) {
              resolve(body.data)
              return
            }
          } catch {
            // Not a Rungbook server.
          }
          resolve(null)
        })
      }
    )
    request.on("error", () => resolve(null))
    request.on("timeout", () => {
      request.destroy()
      resolve(null)
    })
  })
}

function sameFile(left, right) {
  if (!left || !right) return false
  return path.resolve(left) === path.resolve(right)
}

async function ensureServer({ execPath, script, dataFile, port, token, logFile }) {
  const current = await readHealth(port)
  if (current && current.name === "Rungbook") {
    if (current.dataFile && !sameFile(current.dataFile, dataFile)) {
      throw new Error(
        `Port ${port} is already used by the database at ${current.dataFile}.`
      )
    }
    if (current.dataFile) return current
  }

  fs.mkdirSync(path.dirname(logFile), { recursive: true })
  fs.writeFileSync(logFile, "")
  const log = fs.openSync(logFile, "a")
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" }
  if (token) env.RUNGBOOK_TOKEN = token
  else delete env.RUNGBOOK_TOKEN
  const child = spawn(
    execPath,
    [script, "--data", dataFile, "--host", "0.0.0.0", "--port", String(port)],
    {
      detached: true,
      stdio: ["ignore", log, log],
      windowsHide: true,
      env,
    }
  )
  child.unref()
  fs.closeSync(log)

  const started = Date.now()
  while (Date.now() - started < 6000) {
    const next = await readHealth(port)
    if (next && next.name === "Rungbook" && sameFile(next.dataFile, dataFile)) {
      return next
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  let detail = ""
  try {
    detail = fs.readFileSync(logFile, "utf8").trim().split("\n").pop() || ""
  } catch {
    detail = ""
  }
  throw new Error(
    detail
      ? `The database server did not start. ${detail}`
      : "The database server did not start. Check that the port is free and the file can be created."
  )
}

function stopServer(port, token) {
  return new Promise((resolve) => {
    const payload = Buffer.from("{}")
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/api/shutdown",
        method: "POST",
        timeout: 2000,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": payload.length,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      (response) => {
        response.resume()
        resolve(response.statusCode === 200)
      }
    )
    request.on("error", () => resolve(false))
    request.on("timeout", () => {
      request.destroy()
      resolve(false)
    })
    request.end(payload)
  })
}

module.exports = {
  shareUrls,
  readHealth,
  ensureServer,
  stopServer,
}
