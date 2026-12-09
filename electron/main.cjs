const { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } = require("electron")
const fs = require("node:fs")
const path = require("node:path")
const db = require("./db.cjs")

const DEV_URL = "http://127.0.0.1:47321"

app.setName("Rungbook")
const userDir = path.join(app.getPath("appData"), "Rungbook")
app.setPath("userData", userDir)

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWindow = null
const devUrl = process.env.VITE_DEV_SERVER_URL === DEV_URL ? DEV_URL : ""

function databaseFile() {
  return path.join(userDir, "rungbook.sqlite")
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, payload) => {
    try {
      const data = await fn(payload)
      return { ok: true, data }
    } catch (error) {
      if (error instanceof db.AppError) {
        return { ok: false, error: error.message }
      }
      console.error(channel, error)
      return { ok: false, error: "Something went wrong." }
    }
  })
}

function payloadOf(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new db.AppError("That request is not valid.")
  }
  return payload
}

function registerHandlers() {
  handle("projects:list", () => db.listProjects())
  handle("projects:create", (payload) => db.createProject(payloadOf(payload).name))
  handle("projects:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameProject(body.id, body.name)
  })
  handle("projects:delete", (payload) => db.deleteProject(payloadOf(payload).id))

  handle("programs:list", (payload) => db.listPrograms(payloadOf(payload).projectId))
  handle("programs:create", (payload) => {
    const body = payloadOf(payload)
    return db.createProgram(body.projectId, body.name)
  })
  handle("programs:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameProgram(body.id, body.name)
  })
  handle("programs:delete", (payload) => db.deleteProgram(payloadOf(payload).id))

  handle("routines:list", (payload) => db.listRoutines(payloadOf(payload).projectId))
  handle("routines:create", (payload) => {
    const body = payloadOf(payload)
    return db.createRoutine(body.projectId, body.name)
  })
  handle("routines:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameRoutine(body.id, body.name)
  })
  handle("routines:delete", (payload) => db.deleteRoutine(payloadOf(payload).id))

  handle("types:list", () => db.listTypes())
  handle("types:create", (payload) => db.createType(payloadOf(payload).name))
  handle("types:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameType(body.id, body.name)
  })
  handle("types:delete", (payload) => db.deleteType(payloadOf(payload).id))

  handle("issues:list", (payload) => db.listIssues(payloadOf(payload).projectId))
  handle("issues:create", (payload) => db.createIssue(payloadOf(payload)))
  handle("issues:update", (payload) => {
    const body = payloadOf(payload)
    return db.updateIssue(body.id, body)
  })
  handle("issues:setStatus", (payload) => {
    const body = payloadOf(payload)
    return db.setIssueStatus(body.id, body.status)
  })
  handle("issues:delete", (payload) => db.deleteIssue(payloadOf(payload).id))

  handle("app:dataFile", () => db.getDataFilePath())
  handle("app:showDataFile", () => {
    shell.showItemInFolder(db.getDataFilePath())
    return null
  })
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
      submenu: [process.platform === "darwin" ? { role: "close" } : { role: "quit" }],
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
          label: "Show data file",
          click: () => shell.showItemInFolder(db.getDataFilePath()),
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

function start() {
  fs.mkdirSync(userDir, { recursive: true })
  try {
    db.openDatabase(databaseFile())
  } catch (error) {
    console.error(error)
    dialog.showErrorBox(
      "Rungbook",
      "Could not open the local database in the Rungbook folder."
    )
    app.quit()
    return
  }

  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })

  if (!devUrl) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          "Content-Security-Policy": [
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:",
          ],
        },
      })
    })
  }

  registerHandlers()
  installMenu()
  createWindow()
}

if (gotLock) {
  app.on("second-instance", () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(start)

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })

  app.on("before-quit", () => {
    db.closeDatabase()
  })
}
