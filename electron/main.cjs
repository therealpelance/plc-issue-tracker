const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  session,
  shell,
} = require("electron")
const fs = require("node:fs")
const path = require("node:path")
const client = require("./client.cjs")
const host = require("./host.cjs")
const settingsStore = require("./settings.cjs")

const DEV_URL = "http://127.0.0.1:47321"

app.setName("Rungbook")
const userDir = path.join(app.getPath("appData"), "Rungbook")
app.setPath("userData", userDir)

const serverMode = process.argv.includes("--server")
const devUrl = process.env.VITE_DEV_SERVER_URL === DEV_URL ? DEV_URL : ""
let mainWindow = null
let settings = settingsStore.loadSettings(
  userDir,
  path.join(userDir, "rungbook.sqlite")
)
const gotLock = serverMode ? false : app.requestSingleInstanceLock()

if (!serverMode && !gotLock) app.quit()

function serverScriptPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "server", "server.cjs")
  }
  return path.join(__dirname, "server.cjs")
}

function localUrl(port) {
  return `http://127.0.0.1:${port}`
}

async function serverIsRunning() {
  if (!settings.host.enabled) return false
  const health = await host.readHealth(settings.host.port)
  return Boolean(
    health &&
      health.name === "Rungbook" &&
      health.dataFile &&
      path.resolve(health.dataFile) === path.resolve(settings.host.dataFile)
  )
}

async function status() {
  const running = await serverIsRunning()
  return {
    serverUrl: settings.serverUrl,
    token: settings.token,
    hosting: settings.host.enabled,
    serverRunning: running,
    hostToken: settings.host.token,
    dataFile: settings.host.dataFile,
    port: settings.host.port,
    shareUrls: running ? host.shareUrls(settings.host.port) : [],
  }
}

function remember() {
  settingsStore.saveSettings(userDir, settings)
}

async function callDatabase(method, pathname, body) {
  if (!settings.serverUrl) {
    return {
      ok: false,
      error: "Choose a database server in Database settings.",
    }
  }
  return client.request(settings.serverUrl, settings.token, method, pathname, body)
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, payload) => {
    try {
      return await fn(payload ?? {})
    } catch (error) {
      console.error(channel, error)
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Something went wrong.",
      }
    }
  })
}

function payloadOf(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("That request is not valid.")
  }
  return payload
}

function registerHandlers() {
  handle("settings:get", () => status().then((data) => ({ ok: true, data })))
  handle("settings:save", async (payload) => {
    const body = payloadOf(payload)
    const serverUrl = settingsStore.normalizeServerUrl(body.serverUrl)
    const token = settingsStore.cleanToken(body.token)
    if (
      settings.host.enabled &&
      serverUrl !== localUrl(settings.host.port)
    ) {
      return {
        ok: false,
        error: "Stop hosting before connecting to a different database server.",
      }
    }
    const probe = await client.request(serverUrl, token, "GET", "/api/projects")
    if (!probe.ok) return probe
    settings.serverUrl = serverUrl
    settings.token = token
    remember()
    return { ok: true, data: await status() }
  })
  handle("settings:chooseFile", async () => {
    const result = await dialog.showSaveDialog(mainWindow ?? undefined, {
      title: "Rungbook database file",
      defaultPath: settings.host.dataFile,
      buttonLabel: "Use this file",
      filters: [{ name: "Rungbook database", extensions: ["sqlite"] }],
    })
    if (result.canceled || !result.filePath) return { ok: true, data: null }
    return { ok: true, data: result.filePath }
  })
  handle("settings:startHost", async (payload) => {
    const body = payloadOf(payload)
    const dataFile = settingsStore.normalizeDataFile(body.dataFile)
    const port = settingsStore.normalizePort(body.port)
    const token = settingsStore.cleanToken(body.token)
    fs.mkdirSync(path.dirname(dataFile), { recursive: true })
    await host.ensureServer({
      execPath: process.execPath,
      script: serverScriptPath(),
      dataFile,
      port,
      token,
      logFile: path.join(userDir, "server.log"),
    })
    settings.host = { enabled: true, dataFile, port, token }
    settings.serverUrl = localUrl(port)
    settings.token = token
    remember()
    return { ok: true, data: await status() }
  })
  handle("settings:stopHost", async () => {
    const stopped = await host.stopServer(settings.host.port, settings.host.token)
    if (!stopped && (await serverIsRunning())) {
      return {
        ok: false,
        error: "The database server is still running. Try again in a moment.",
      }
    }
    settings.host.enabled = false
    if (settings.serverUrl === localUrl(settings.host.port)) {
      settings.serverUrl = ""
      settings.token = ""
    }
    remember()
    return { ok: true, data: await status() }
  })
  handle("settings:showFile", () => {
    if (!fs.existsSync(settings.host.dataFile)) {
      return { ok: false, error: "The database file is not on this computer yet." }
    }
    shell.showItemInFolder(settings.host.dataFile)
    return { ok: true, data: null }
  })
  handle("settings:copy", (payload) => {
    const text = payloadOf(payload).text
    if (typeof text !== "string" || !text) {
      return { ok: false, error: "There is nothing to copy." }
    }
    clipboard.writeText(text)
    return { ok: true, data: null }
  })

  handle("projects:list", () => callDatabase("GET", "/api/projects"))
  handle("projects:create", (payload) =>
    callDatabase("POST", "/api/projects", { name: payloadOf(payload).name })
  )
  handle("projects:rename", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("PATCH", `/api/projects/${body.id}`, { name: body.name })
  })
  handle("projects:delete", (payload) =>
    callDatabase("DELETE", `/api/projects/${payloadOf(payload).id}`)
  )

  handle("programs:list", (payload) =>
    callDatabase("GET", `/api/projects/${payloadOf(payload).projectId}/programs`)
  )
  handle("programs:create", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("POST", `/api/projects/${body.projectId}/programs`, {
      name: body.name,
    })
  })
  handle("programs:rename", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("PATCH", `/api/programs/${body.id}`, { name: body.name })
  })
  handle("programs:delete", (payload) =>
    callDatabase("DELETE", `/api/programs/${payloadOf(payload).id}`)
  )

  handle("routines:list", (payload) =>
    callDatabase("GET", `/api/projects/${payloadOf(payload).projectId}/routines`)
  )
  handle("routines:create", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("POST", `/api/projects/${body.projectId}/routines`, {
      name: body.name,
    })
  })
  handle("routines:rename", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("PATCH", `/api/routines/${body.id}`, { name: body.name })
  })
  handle("routines:delete", (payload) =>
    callDatabase("DELETE", `/api/routines/${payloadOf(payload).id}`)
  )

  handle("types:list", () => callDatabase("GET", "/api/types"))
  handle("types:create", (payload) =>
    callDatabase("POST", "/api/types", { name: payloadOf(payload).name })
  )
  handle("types:rename", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("PATCH", `/api/types/${body.id}`, { name: body.name })
  })
  handle("types:delete", (payload) =>
    callDatabase("DELETE", `/api/types/${payloadOf(payload).id}`)
  )

  handle("issues:list", (payload) =>
    callDatabase("GET", `/api/projects/${payloadOf(payload).projectId}/issues`)
  )
  handle("issues:create", (payload) =>
    callDatabase("POST", "/api/issues", payloadOf(payload))
  )
  handle("issues:update", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("PATCH", `/api/issues/${body.id}`, body)
  })
  handle("issues:setStatus", (payload) => {
    const body = payloadOf(payload)
    return callDatabase("POST", `/api/issues/${body.id}/status`, {
      status: body.status,
    })
  })
  handle("issues:delete", (payload) =>
    callDatabase("DELETE", `/api/issues/${payloadOf(payload).id}`)
  )
}

function installMenu() {
  const template = []
  if (process.platform === "darwin") {
    template.push({
      label: app.name,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    })
  }
  template.push(
    {
      label: "File",
      submenu: [
        {
          label: "Database settings",
          accelerator: "CmdOrCtrl+,",
          click: () => mainWindow?.webContents.send("settings:open"),
        },
        { type: "separator" },
        process.platform === "darwin" ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Database settings",
          click: () => mainWindow?.webContents.send("settings:open"),
        },
      ],
    }
  )
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: "Rungbook",
    backgroundColor: "#e7e1d4",
    icon: path.join(__dirname, "../build/icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.once("ready-to-show", () => window.show())
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
  window.webContents.on("will-navigate", (event, url) => {
    if (devUrl && url.startsWith(devUrl)) return
    if (!devUrl && url.startsWith("file:")) return
    event.preventDefault()
  })

  if (devUrl) {
    void window.loadURL(devUrl)
  } else {
    void window.loadFile(path.join(__dirname, "../dist/index.html"))
  }

  mainWindow = window
}

async function resumeHost() {
  if (!settings.host.enabled) return
  try {
    await host.ensureServer({
      execPath: process.execPath,
      script: serverScriptPath(),
      dataFile: settings.host.dataFile,
      port: settings.host.port,
      token: settings.host.token,
      logFile: path.join(userDir, "server.log"),
    })
    settings.serverUrl = localUrl(settings.host.port)
    settings.token = settings.host.token
    remember()
  } catch (error) {
    console.error(error)
  }
}

function startInterface() {
  fs.mkdirSync(userDir, { recursive: true })
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })

  if (!devUrl) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          "Content-Security-Policy": [
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'",
          ],
        },
      })
    })
  }

  registerHandlers()
  installMenu()
  void resumeHost().finally(createWindow)
}

function readServerFlag(name) {
  const index = process.argv.indexOf(name)
  if (index === -1) return ""
  return process.argv[index + 1] || ""
}

async function startServerMode() {
  const data = readServerFlag("--data") || settings.host.dataFile
  const portFlag = readServerFlag("--port")
  const port = portFlag ? settingsStore.normalizePort(portFlag) : settings.host.port
  const token = process.env.RUNGBOOK_TOKEN || settings.host.token || ""
  await require("./server.cjs").startServer({
    data,
    host: "0.0.0.0",
    port,
    token,
  })
  console.log(`Rungbook database listening on port ${port}`)
}

if (serverMode) {
  app.whenReady().then(() => {
    startServerMode().catch((error) => {
      console.error(error instanceof Error ? error.message : error)
      app.exit(1)
    })
  })
} else if (gotLock) {
  app.on("second-instance", () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(startInterface)

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })
}
