const http = require("node:http")
const fs = require("node:fs")
const path = require("node:path")
const { timingSafeEqual } = require("node:crypto")
const db = require("./db.cjs")

const MAX_BODY = 256 * 1024
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/

function readOptions(argv, env) {
  const options = {
    data: "",
    host: "0.0.0.0",
    port: 47421,
    token: typeof env.RUNGBOOK_TOKEN === "string" ? env.RUNGBOOK_TOKEN : "",
    help: false,
  }
  for (let index = 2; index < argv.length; index += 1) {
    const arg = argv[index]
    const value = argv[index + 1]
    if (arg === "--help" || arg === "-h") {
      options.help = true
    } else if (arg === "--data" && value) {
      options.data = value
      index += 1
    } else if (arg === "--host" && value) {
      options.host = value
      index += 1
    } else if (arg === "--port" && value) {
      options.port = Number(value)
      index += 1
    } else {
      throw new Error(`Unknown argument ${arg}. Use --data, --host, and --port.`)
    }
  }
  if (!options.data && env.RUNGBOOK_DATA) options.data = env.RUNGBOOK_DATA
  if (!argv.includes("--port") && env.RUNGBOOK_PORT) {
    options.port = Number(env.RUNGBOOK_PORT)
  }
  return options
}

function helpText() {
  return [
    "Rungbook database server",
    "",
    "  node electron/server.cjs --data /path/to/rungbook.sqlite --port 47421",
    "",
    "Set RUNGBOOK_TOKEN to require that same access key from every client.",
    "Other computers install the Rungbook app and enter http://this-computer:47421.",
  ].join("\n")
}

function tokenMatches(header, token) {
  if (!token) return true
  const expected = Buffer.from(`Bearer ${token}`)
  const actual = Buffer.from(typeof header === "string" ? header : "")
  if (expected.length !== actual.length) return false
  return timingSafeEqual(expected, actual)
}

function isLoopback(request) {
  const address = request.socket.remoteAddress || ""
  return (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1"
  )
}

function crossSite(request) {
  const site = request.headers["sec-fetch-site"]
  return typeof site === "string" && site !== "same-origin" && site !== "none"
}

function send(response, status, body) {
  const payload = Buffer.from(JSON.stringify(body))
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": payload.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  })
  response.end(payload)
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    request.on("data", (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("too large"), { status: 413 }))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on("end", () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"))
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new db.AppError("That request is not valid."))
          return
        }
        resolve(parsed)
      } catch {
        reject(new db.AppError("That request is not valid."))
      }
    })
    request.on("error", reject)
  })
}

function pathId(value) {
  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    throw new db.AppError("That request is not valid.")
  }
  if (!ID_RE.test(decoded)) throw new db.AppError("That request is not valid.")
  return decoded
}

function matched(data) {
  return { matched: true, data }
}

function route(method, pathname, body) {
  const parts = pathname.split("/").filter(Boolean)
  if (parts[0] !== "api") return { matched: false }

  if (parts[1] === "projects" && parts.length === 2 && method === "GET") {
    return matched(db.listProjects())
  }
  if (parts[1] === "projects" && parts.length === 2 && method === "POST") {
    return matched(db.createProject(body.name))
  }
  if (parts[1] === "projects" && parts.length === 3 && method === "PATCH") {
    return matched(db.renameProject(pathId(parts[2]), body.name))
  }
  if (parts[1] === "projects" && parts.length === 3 && method === "DELETE") {
    return matched(db.deleteProject(pathId(parts[2])))
  }
  if (
    parts[1] === "projects" &&
    parts.length === 4 &&
    parts[3] === "programs" &&
    method === "GET"
  ) {
    return matched(db.listPrograms(pathId(parts[2])))
  }
  if (
    parts[1] === "projects" &&
    parts.length === 4 &&
    parts[3] === "programs" &&
    method === "POST"
  ) {
    return matched(db.createProgram(pathId(parts[2]), body.name))
  }
  if (
    parts[1] === "projects" &&
    parts.length === 4 &&
    parts[3] === "routines" &&
    method === "GET"
  ) {
    return matched(db.listRoutines(pathId(parts[2])))
  }
  if (
    parts[1] === "projects" &&
    parts.length === 4 &&
    parts[3] === "routines" &&
    method === "POST"
  ) {
    return matched(db.createRoutine(pathId(parts[2]), body.name))
  }
  if (
    parts[1] === "projects" &&
    parts.length === 4 &&
    parts[3] === "issues" &&
    method === "GET"
  ) {
    return matched(db.listIssues(pathId(parts[2])))
  }
  if (parts[1] === "programs" && parts.length === 3 && method === "PATCH") {
    return matched(db.renameProgram(pathId(parts[2]), body.name))
  }
  if (parts[1] === "programs" && parts.length === 3 && method === "DELETE") {
    return matched(db.deleteProgram(pathId(parts[2])))
  }
  if (parts[1] === "routines" && parts.length === 3 && method === "PATCH") {
    return matched(db.renameRoutine(pathId(parts[2]), body.name))
  }
  if (parts[1] === "routines" && parts.length === 3 && method === "DELETE") {
    return matched(db.deleteRoutine(pathId(parts[2])))
  }
  if (parts[1] === "types" && parts.length === 2 && method === "GET") {
    return matched(db.listTypes())
  }
  if (parts[1] === "types" && parts.length === 2 && method === "POST") {
    return matched(db.createType(body.name))
  }
  if (parts[1] === "types" && parts.length === 3 && method === "PATCH") {
    return matched(db.renameType(pathId(parts[2]), body.name))
  }
  if (parts[1] === "types" && parts.length === 3 && method === "DELETE") {
    return matched(db.deleteType(pathId(parts[2])))
  }
  if (parts[1] === "issues" && parts.length === 2 && method === "POST") {
    return matched(db.createIssue(body))
  }
  if (parts[1] === "issues" && parts.length === 3 && method === "PATCH") {
    return matched(db.updateIssue(pathId(parts[2]), body))
  }
  if (
    parts[1] === "issues" &&
    parts.length === 4 &&
    parts[3] === "status" &&
    method === "POST"
  ) {
    return matched(db.setIssueStatus(pathId(parts[2]), body.status))
  }
  if (parts[1] === "issues" && parts.length === 3 && method === "DELETE") {
    return matched(db.deleteIssue(pathId(parts[2])))
  }
  return { matched: false }
}

function createHandler(token) {
  return async (request, response) => {
    try {
      if (crossSite(request)) {
        send(response, 403, {
          ok: false,
          error: "This database does not accept browser requests from other sites.",
        })
        return
      }
      const url = new URL(request.url || "/", "http://127.0.0.1")
      const pathname = url.pathname
      const shuttingDown =
        request.method === "POST" && pathname === "/api/shutdown"
      const health = request.method === "GET" && pathname === "/api/health"
      if (!health && !shuttingDown && !tokenMatches(request.headers.authorization, token)) {
        send(response, 401, { ok: false, error: "The access key was rejected." })
        return
      }
      if (shuttingDown) {
        if (!isLoopback(request) || !tokenMatches(request.headers.authorization, token)) {
          send(response, 403, { ok: false, error: "That request is not allowed." })
          return
        }
        send(response, 200, { ok: true, data: null })
        setTimeout(() => process.exit(0), 20)
        return
      }
      if (health) {
        send(response, 200, {
          ok: true,
          data: {
            name: "Rungbook",
            auth: Boolean(token),
            ...(isLoopback(request) ? { dataFile: db.getDataFilePath() } : {}),
          },
        })
        return
      }
      const body =
        request.method === "GET" || request.method === "DELETE"
          ? {}
          : await readBody(request)
      const result = route(request.method || "GET", pathname, body)
      if (!result.matched) {
        send(response, 404, { ok: false, error: "That request was not found." })
        return
      }
      send(response, 200, { ok: true, data: result.data })
    } catch (error) {
      if (error && error.status === 413) {
        send(response, 413, { ok: false, error: "That request is too large." })
        return
      }
      if (error instanceof db.AppError) {
        send(response, 400, { ok: false, error: error.message })
        return
      }
      console.error(error)
      if (!response.headersSent) {
        send(response, 500, { ok: false, error: "Something went wrong." })
      }
    }
  }
}

function startServer(options) {
  const data = options.data
  if (!data) throw new Error("Choose a database file with --data.")
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    throw new Error("The port must be a number from 1 to 65535.")
  }
  if (data !== ":memory:") {
    const resolved = path.resolve(data)
    fs.mkdirSync(path.dirname(resolved), { recursive: true })
    db.openDatabase(resolved)
  } else {
    db.openDatabase(data)
  }
  const server = http.createServer(createHandler(options.token || ""))
  server.requestTimeout = 15000
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(options.port, options.host || "0.0.0.0", () => {
      const address = server.address()
      const port = typeof address === "object" && address ? address.port : options.port
      resolve({
        port,
        dataFile: db.getDataFilePath(),
        close() {
          return new Promise((done) => {
            server.close(() => {
              db.closeDatabase()
              done()
            })
          })
        },
      })
    })
  })
}

async function main(argv = process.argv, env = process.env) {
  const options = readOptions(argv, env)
  if (options.help) {
    console.log(helpText())
    return
  }
  const running = await startServer(options)
  console.log(
    `Rungbook database listening on port ${running.port} (${running.dataFile})`
  )
}

module.exports = {
  readOptions,
  startServer,
  main,
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
