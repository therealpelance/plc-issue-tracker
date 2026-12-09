const http = require("node:http")
const https = require("node:https")

function request(baseUrl, token, method, pathname, body) {
  return new Promise((resolve) => {
    let url
    try {
      url = new URL(pathname, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`)
    } catch {
      resolve({
        ok: false,
        error: "Enter the database server address, such as http://plc-server:47421.",
      })
      return
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      resolve({
        ok: false,
        error: "The database address must start with http:// or https://.",
      })
      return
    }
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body))
    const lib = url.protocol === "https:" ? https : http
    const headers = { Accept: "application/json" }
    if (payload) {
      headers["Content-Type"] = "application/json"
      headers["Content-Length"] = String(payload.length)
    }
    if (token) headers.Authorization = `Bearer ${token}`
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        timeout: 8000,
      },
      (response) => {
        const chunks = []
        response.on("data", (chunk) => chunks.push(chunk))
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8")
          let parsed = null
          try {
            parsed = JSON.parse(text)
          } catch {
            parsed = null
          }
          if (response.statusCode === 401) {
            resolve({ ok: false, error: "The access key was rejected." })
            return
          }
          if (parsed && parsed.ok === true) {
            resolve({ ok: true, data: parsed.data })
            return
          }
          if (parsed && parsed.ok === false && typeof parsed.error === "string") {
            resolve({ ok: false, error: parsed.error })
            return
          }
          resolve({
            ok: false,
            error: "The database server sent a response Rungbook could not read.",
          })
        })
      }
    )
    req.on("timeout", () => req.destroy(new Error("timeout")))
    req.on("error", () => {
      resolve({
        ok: false,
        error: `Can't reach the database server at ${baseUrl}.`,
      })
    })
    req.end(payload || undefined)
  })
}

module.exports = { request }
