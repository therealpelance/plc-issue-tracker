const { contextBridge, ipcRenderer } = require("electron")

function invoke(channel, payload) {
  return ipcRenderer.invoke(channel, payload)
}

contextBridge.exposeInMainWorld("issuehub", {
  currentUser: () => invoke("app:user"),
  getDatabase: () => invoke("settings:get"),
  saveDatabase: (databasePath, updatesFolder) =>
    invoke("settings:save", { databasePath, updatesFolder }),
  chooseDatabaseFile: () => invoke("settings:chooseFile"),
  chooseUpdatesFolder: () => invoke("settings:chooseFolder"),
  showDatabaseFile: () => invoke("settings:showFile"),
  copyText: (text) => invoke("settings:copy", { text }),
  onOpenSettings: (callback) => {
    const listener = () => callback()
    ipcRenderer.on("settings:open", listener)
    return () => ipcRenderer.removeListener("settings:open", listener)
  },
  onOpenAppearance: (callback) => {
    const listener = () => callback()
    ipcRenderer.on("appearance:open", listener)
    return () => ipcRenderer.removeListener("appearance:open", listener)
  },
  onOpenUsers: (callback) => {
    const listener = () => callback()
    ipcRenderer.on("users:open", listener)
    return () => ipcRenderer.removeListener("users:open", listener)
  },
  onOpenHelp: (callback) => {
    const listener = () => callback()
    ipcRenderer.on("help:open", listener)
    return () => ipcRenderer.removeListener("help:open", listener)
  },
  onOpenReports: (callback) => {
    const listener = () => callback()
    ipcRenderer.on("reports:open", listener)
    return () => ipcRenderer.removeListener("reports:open", listener)
  },
  reportOptions: () => invoke("reports:options"),
  runReport: (filters) => invoke("reports:run", filters),
  listUsers: () => invoke("users:list"),
  userAccess: () => invoke("users:access"),
  saveUsers: (users) => invoke("users:save", { users }),
  deleteUser: (id) => invoke("users:delete", { id }),
  listProjects: () => invoke("projects:list"),
  createProject: (name) => invoke("projects:create", { name }),
  renameProject: (id, name) => invoke("projects:rename", { id, name }),
  deleteProject: (id) => invoke("projects:delete", { id }),
  moveProject: (id, folderId) => invoke("projects:move", { id, folderId }),
  chooseAcdFile: (acdPath) => invoke("projects:chooseAcd", { acdPath }),
  setProjectAcd: (id, acdPath) => invoke("projects:setAcd", { id, acdPath }),
  importLogixProject: (id, acdPath) =>
    invoke("projects:importLogix", { id, acdPath }),
  listFolders: () => invoke("folders:list"),
  createFolder: (name) => invoke("folders:create", { name }),
  renameFolder: (id, name) => invoke("folders:rename", { id, name }),
  deleteFolder: (id) => invoke("folders:delete", { id }),
  listPrograms: (projectId) => invoke("programs:list", { projectId }),
  createProgram: (projectId, name) =>
    invoke("programs:create", { projectId, name }),
  renameProgram: (id, name) => invoke("programs:rename", { id, name }),
  deleteProgram: (id) => invoke("programs:delete", { id }),
  listRoutines: (projectId) => invoke("routines:list", { projectId }),
  createRoutine: (projectId, programId, name) =>
    invoke("routines:create", { projectId, programId, name }),
  renameRoutine: (id, name) => invoke("routines:rename", { id, name }),
  assignRoutine: (id, programId) =>
    invoke("routines:assign", { id, programId }),
  deleteRoutine: (id) => invoke("routines:delete", { id }),
  listTypes: () => invoke("types:list"),
  createType: (name) => invoke("types:create", { name }),
  renameType: (id, name) => invoke("types:rename", { id, name }),
  deleteType: (id) => invoke("types:delete", { id }),
  listIssues: (projectId) => invoke("issues:list", { projectId }),
  listClaimedIssues: () => invoke("issues:claimed"),
  createIssue: (input) => invoke("issues:create", input),
  updateIssue: (id, input) => invoke("issues:update", { id, ...input }),
  setIssueStatus: (id, status) => invoke("issues:setStatus", { id, status }),
  claimIssue: (id) => invoke("issues:claim", { id }),
  assignIssue: (id, userId) => invoke("issues:assign", { id, userId }),
  releaseIssue: (id) => invoke("issues:release", { id }),
  deleteIssue: (id) => invoke("issues:delete", { id }),
  startIssueTimer: (id) => invoke("issues:startTimer", { id }),
  pauseIssueTimer: (id) => invoke("issues:pauseTimer", { id }),
  checkForUpdate: () => invoke("updates:check"),
  installUpdate: () => invoke("updates:install"),
  installedUpdate: () => invoke("updates:installed"),
  acknowledgeUpdate: () => invoke("updates:acknowledge"),
  onUpdateOffer: (callback) => {
    const listener = (_event, offer) => callback(offer ?? null)
    ipcRenderer.on("updates:offer", listener)
    return () => ipcRenderer.removeListener("updates:offer", listener)
  },
})
