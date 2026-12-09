import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const server = require("../electron/server.cjs")

async function call(port, method, pathname, body, headers = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

test("two clients share one database server", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rungbook-server-"))
  const file = join(dir, "rungbook.sqlite")
  const running = await server.startServer({
    data: file,
    host: "127.0.0.1",
    port: 0,
    token: "shop-key",
  })
  try {
    const health = await call(running.port, "GET", "/api/health")
    assert.equal(health.status, 200)
    assert.equal(health.body.data.name, "Rungbook")
    assert.equal(health.body.data.auth, true)
    assert.equal(health.body.data.dataFile, file)

    const denied = await call(running.port, "GET", "/api/projects")
    assert.equal(denied.status, 401)

    const browser = await call(running.port, "GET", "/api/projects", undefined, {
      Authorization: "Bearer shop-key",
      "Sec-Fetch-Site": "cross-site",
    })
    assert.equal(browser.status, 403)

    const auth = { Authorization: "Bearer shop-key" }
    const created = await call(
      running.port,
      "POST",
      "/api/projects",
      { name: "Line 3 Packer" },
      auth
    )
    assert.equal(created.status, 200)
    const project = created.body.data

    const fromOtherClient = await call(
      running.port,
      "GET",
      "/api/projects",
      undefined,
      auth
    )
    assert.equal(fromOtherClient.body.data[0].name, "Line 3 Packer")

    const removed = await call(
      running.port,
      "DELETE",
      `/api/projects/${project.id}`,
      undefined,
      auth
    )
    assert.equal(removed.status, 200)
    assert.equal(removed.body.data, null)
  } finally {
    await running.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a restarted server still has the issues", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rungbook-server-"))
  const file = join(dir, "shared.sqlite")
  const first = await server.startServer({
    data: file,
    host: "127.0.0.1",
    port: 0,
    token: "",
  })
  const created = await call(first.port, "POST", "/api/projects", {
    name: "Filler",
  })
  assert.equal(created.body.data.name, "Filler")
  await first.close()

  const second = await server.startServer({
    data: file,
    host: "127.0.0.1",
    port: 0,
    token: "",
  })
  try {
    const listed = await call(second.port, "GET", "/api/projects")
    assert.deepEqual(
      listed.body.data.map((project) => project.name),
      ["Filler"]
    )
  } finally {
    await second.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
