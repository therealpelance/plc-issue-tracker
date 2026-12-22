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
const db = require("./db.cjs")
const logix = require("./logix-import.cjs")
const editors = require("./editors.cjs")
const settingsStore = require("./settings.cjs")
const updates = require("./updates.cjs")
const users = require("./user.cjs")

const DEV_URL = "http://127.0.0.1:47321"

function adoptLegacySettings(nextDir) {
  const nextFile = path.join(nextDir, "connection.json")
  const previousFile = path.join(app.getPath("appData"), "Rungbook", "connection.json")
  if (fs.existsSync(nextFile) || !fs.existsSync(previousFile)) return
  fs.mkdirSync(nextDir, { recursive: true })
  fs.copyFileSync(previousFile, nextFile)
}

app.setName("IssueHub")
const userDir = path.join(app.getPath("appData"), "IssueHub")
app.setPath("userData", userDir)
adoptLegacySettings(userDir)

const devUrl = process.env.VITE_DEV_SERVER_URL === DEV_URL ? DEV_URL : ""
let mainWindow = null
let settings = settingsStore.loadSettings(userDir)
let openError = null
let stopUpdateSchedule = () => {}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

function status() {
  return {
    databasePath: settings.databasePath,
    updatesFolder: settings.updatesFolder,
    error: openError,
  }
}

function activeUpdatesFolder() {
  if (settings.updatesFolder) return settings.updatesFolder
  if (!settings.databasePath) return ""
  return path.dirname(settings.databasePath)
}

async function publishUpdateOffer() {
  const offer = await updates.findUpdate(activeUpdatesFolder(), app.getVersion())
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("updates:offer", offer)
  }
  return offer
}

function remember() {
  settingsStore.saveSettings(userDir, settings)
}

function openFailure(error) {
  const text = error instanceof Error ? error.message : ""
  if (error instanceof db.AppError) return error.message
  if (/unable to open database file|SQLITE_CANTOPEN/i.test(text)) {
    return "Could not open that database file. Connect the shared folder and make sure you can create files there."
  }
  if (/database is locked|SQLITE_BUSY/i.test(text)) {
    return "The database is busy. Wait a moment and try again."
  }
  return "Could not open that database file."
}

function openConfiguredDatabase() {
  openError = null
  if (!settings.databasePath) return
  const folder = path.dirname(settings.databasePath)
  if (!fs.existsSync(folder)) {
    openError =
      "The shared folder was not found. Connect it, then open Database settings and try again."
    return
  }
  try {
    db.openDatabase(settings.databasePath)
    prepareEditorsFile()
    rememberCurrentUser()
  } catch (error) {
    console.error(error)
    openError = openFailure(error)
  }
}

function prepareEditorsFile() {
  const file = editors.editorsFile(settings.databasePath)
  if (!file) return
  try {
    editors.ensureFile(file)
  } catch (error) {
    console.error(error)
  }
}

function currentUserAccess() {
  const editorsFile = editors.editorsFile(settings.databasePath)
  if (!editorsFile) return { canEdit: false }
  let names = []
  try {
    editors.ensureFile(editorsFile)
    names = editors.readEditors(editorsFile)
  } catch (error) {
    console.error(error)
  }
  let canEdit = false
  try {
    canEdit = editors.allowsEdit(users.currentUser(), names)
  } catch (error) {
    console.error(error)
  }
  return { canEdit }
}

function requireEditor() {
  if (!currentUserAccess().canEdit) {
    throw new db.AppError("This account cannot edit users.")
  }
}

function rememberCurrentUser() {
  try {
    db.ensureUser(users.currentUser())
  } catch (error) {
    console.error(error)
  }
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, payload) => {
    try {
      const data = await fn(payload ?? {})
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

function actor() {
  try {
    return users.currentUser()
  } catch (error) {
    throw new db.AppError(
      error instanceof Error ? error.message : "Could not read the logged-in user."
    )
  }
}

function payloadOf(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new db.AppError("That request is not valid.")
  }
  return payload
}

function registerHandlers() {
  handle("app:user", () => actor())
  handle("users:list", () => {
    db.ensureUser(actor())
    return db.listUsers()
  })
  handle("users:access", () => currentUserAccess())
  handle("users:save", (payload) => {
    requireEditor()
    return db.saveUserNames(payloadOf(payload).users)
  })
  handle("users:delete", (payload) => {
    requireEditor()
    db.deleteUser(payloadOf(payload).id)
    return db.listUsers()
  })
  handle("settings:get", () => status())
  handle("settings:save", (payload) => {
    const body = payloadOf(payload)
    let databasePath
    let updatesFolder
    try {
      databasePath = settingsStore.normalizeDatabasePath(body.databasePath)
      updatesFolder = settingsStore.normalizeUpdatesFolder(body.updatesFolder)
    } catch (error) {
      throw new db.AppError(
        error instanceof Error ? error.message : "Could not save those settings."
      )
    }
    const folder = path.dirname(databasePath)
    if (!fs.existsSync(folder)) {
      throw new db.AppError(
        "That folder was not found. Connect the shared folder, then try the path again."
      )
    }
    try {
      db.openDatabase(databasePath)
    } catch (error) {
      if (error instanceof db.AppError) throw error
      console.error(error)
      throw new db.AppError(openFailure(error))
    }
    settings = { databasePath, updatesFolder }
    openError = null
    prepareEditorsFile()
    rememberCurrentUser()
    remember()
    void publishUpdateOffer()
    return status()
  })
  handle("settings:chooseFolder", async () => {
    const result = await dialog.showOpenDialog(mainWindow ?? undefined, {
      title: "IssueHub updates folder",
      defaultPath:
        settings.updatesFolder ||
        (settings.databasePath ? path.dirname(settings.databasePath) : undefined),
      properties: ["openDirectory"],
      buttonLabel: "Use this folder",
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })
  handle("settings:chooseFile", async () => {
    const result = await dialog.showSaveDialog(mainWindow ?? undefined, {
      title: "IssueHub database file",
      defaultPath: settings.databasePath || "issuehub.sqlite",
      buttonLabel: "Use this file",
      filters: [{ name: "IssueHub database", extensions: ["sqlite"] }],
    })
    if (result.canceled || !result.filePath) return null
    return result.filePath
  })
  handle("settings:showFile", () => {
    if (!settings.databasePath || !fs.existsSync(settings.databasePath)) {
      throw new db.AppError("The database file is not at that path yet.")
    }
    shell.showItemInFolder(settings.databasePath)
    return null
  })
  handle("settings:copy", (payload) => {
    const text = payloadOf(payload).text
    if (typeof text !== "string" || !text) {
      throw new db.AppError("There is nothing to copy.")
    }
    clipboard.writeText(text)
    return null
  })

  handle("projects:list", () => db.listProjects())
  handle("projects:create", (payload) => db.createProject(payloadOf(payload).name))
  handle("projects:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameProject(body.id, body.name)
  })
  handle("projects:delete", (payload) => db.deleteProject(payloadOf(payload).id))
  handle("projects:move", (payload) => {
    const body = payloadOf(payload)
    return db.moveProject(body.id, body.folderId)
  })
  handle("projects:chooseAcd", async (payload) => {
    const current =
      payload && typeof payload.acdPath === "string" ? payload.acdPath.trim() : ""
    const result = await dialog.showOpenDialog(mainWindow ?? undefined, {
      title: "Logix Designer project",
      defaultPath: current || undefined,
      properties: ["openFile"],
      buttonLabel: "Use this project",
      filters: [{ name: "Logix Designer project", extensions: ["acd"] }],
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })
  handle("projects:setAcd", (payload) => {
    const body = payloadOf(payload)
    return db.setProjectAcd(body.id, body.acdPath)
  })
  handle("projects:importLogix", async (payload) => {
    const body = payloadOf(payload)
    const project = db.setProjectAcd(body.id, body.acdPath)
    if (!project.acdPath) throw new db.AppError("Choose an .ACD file first.")
    let names
    try {
      names = await logix.readPrograms(project.acdPath)
    } catch (error) {
      if (error instanceof db.AppError) throw error
      throw new db.AppError(
        error instanceof Error ? error.message : "Could not read that Logix project."
      )
    }
    return db.importProjectNames(body.id, names)
  })

  handle("folders:list", () => db.listFolders())
  handle("folders:create", (payload) => db.createFolder(payloadOf(payload).name))
  handle("folders:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameFolder(body.id, body.name)
  })
  handle("folders:delete", (payload) => db.deleteFolder(payloadOf(payload).id))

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
    return db.createRoutine(body.projectId, body.programId, body.name)
  })
  handle("routines:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameRoutine(body.id, body.name)
  })
  handle("routines:assign", (payload) => {
    const body = payloadOf(payload)
    return db.assignRoutine(body.id, body.programId)
  })
  handle("routines:delete", (payload) => db.deleteRoutine(payloadOf(payload).id))

  handle("types:list", () => db.listTypes())
  handle("types:create", (payload) => db.createType(payloadOf(payload).name))
  handle("types:rename", (payload) => {
    const body = payloadOf(payload)
    return db.renameType(body.id, body.name)
  })
  handle("types:delete", (payload) => db.deleteType(payloadOf(payload).id))

  handle("issues:list", (payload) =>
    db.listIssues(payloadOf(payload).projectId, actor())
  )
  handle("issues:claimed", () => db.listClaimedIssues(actor()))
  handle("issues:startTimer", (payload) =>
    db.startIssueTimer(payloadOf(payload).id, actor())
  )
  handle("issues:pauseTimer", (payload) =>
    db.pauseIssueTimer(payloadOf(payload).id, actor())
  )
  handle("issues:create", (payload) => db.createIssue(payloadOf(payload), actor()))
  handle("issues:update", (payload) => {
    const body = payloadOf(payload)
    return db.updateIssue(body.id, body, actor())
  })
  handle("issues:setStatus", (payload) => {
    const body = payloadOf(payload)
    return db.setIssueStatus(body.id, body.status, actor())
  })
  handle("issues:claim", (payload) => db.claimIssue(payloadOf(payload).id, actor()))
  handle("issues:assign", (payload) => {
    const body = payloadOf(payload)
    return db.assignIssue(body.id, body.userId)
  })
  handle("issues:release", (payload) =>
    db.releaseIssue(payloadOf(payload).id, actor(), {
      editor: currentUserAccess().canEdit,
    })
  )
  handle("issues:delete", (payload) => db.deleteIssue(payloadOf(payload).id))
  handle("reports:options", () => db.reportOptions(currentUserAccess().canEdit))
  handle("reports:run", (payload) =>
    db.runReport(payloadOf(payload), actor(), currentUserAccess().canEdit)
  )

  handle("updates:check", () => publishUpdateOffer())
  handle("updates:installed", () =>
    updates.pendingInstalledUpdate(userDir, app.getVersion())
  )
  handle("updates:acknowledge", () => {
    updates.writeAcknowledgedVersion(userDir, app.getVersion())
    return null
  })
  handle("updates:install", async () => {
    const folder = activeUpdatesFolder()
    const offer = await updates.findUpdate(folder, app.getVersion())
    if (!offer) {
      throw new db.AppError("A newer setup program is no longer in that folder.")
    }
    try {
      await updates.launchInstaller(offer.filePath, folder, app.getPath("temp"))
    } catch (error) {
      throw new db.AppError(
        error instanceof Error ? error.message : "Could not start the setup program."
      )
    }
    setTimeout(() => app.quit(), 300)
    return offer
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
      submenu: [
        {
          label: "Appearance",
          click: () => mainWindow?.webContents.send("appearance:open"),
        },
        {
          label: "User Management",
          click: () => mainWindow?.webContents.send("users:open"),
        },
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
        {
          label: "Reports",
          click: () => mainWindow?.webContents.send("reports:open"),
        },
        { type: "separator" },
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
          label: "How to use IssueHub",
          click: () => mainWindow?.webContents.send("help:open"),
        },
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
    title: "IssueHub",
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
  openConfiguredDatabase()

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
  stopUpdateSchedule = updates.startUpdateSchedule(() => publishUpdateOffer())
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
    stopUpdateSchedule()
    db.closeDatabase()
  })
}
