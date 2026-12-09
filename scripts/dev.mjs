import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import net from "node:net"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const electronPath = require("electron")
const port = 47321
const devUrl = `http://127.0.0.1:${port}`

const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js")
const vite = spawn(
  process.execPath,
  [viteBin, "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  { cwd: root, stdio: "inherit" }
)

function waitForPort() {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ port, host: "127.0.0.1" })
      const retry = () => {
        socket.destroy()
        if (Date.now() - started > 30000) {
          reject(new Error("The dev server did not start."))
          return
        }
        setTimeout(attempt, 200)
      }
      socket.once("connect", () => {
        socket.end()
        resolve()
      })
      socket.once("error", retry)
    }
    attempt()
  })
}

let electron
let stopping = false

function stop(code = 0) {
  if (stopping) return
  stopping = true
  if (!vite.killed) vite.kill("SIGTERM")
  if (electron && !electron.killed) electron.kill("SIGTERM")
  setTimeout(() => process.exit(code), 150)
}

process.on("SIGINT", () => stop(0))
process.on("SIGTERM", () => stop(0))

try {
  await waitForPort()
} catch (error) {
  console.error(error)
  stop(1)
}

const args = []
if (process.env.RUNGBOOK_NO_SANDBOX === "1") {
  args.push("--no-sandbox", "--disable-gpu")
}
args.push(".")

electron = spawn(electronPath, args, {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, VITE_DEV_SERVER_URL: devUrl },
})

electron.on("exit", (code) => stop(code ?? 0))
vite.on("exit", (code) => {
  if (!stopping) stop(code ?? 0)
})
