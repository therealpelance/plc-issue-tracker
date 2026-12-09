const { contextBridge, ipcRenderer } = require("electron")

function invoke(channel, payload) {
  return ipcRenderer.invoke(channel, payload)
}

contextBridge.exposeInMainWorld("rungbook", {
  getConnection: () => invoke("settings:get"),
  saveConnection: (serverUrl, token) =>
    invoke("settings:save", { serverUrl, token }),
  chooseDatabaseFile: () => invoke("settings:chooseFile"),
  startHosting: (dataFile, port, token) =>
    invoke("settings:startHost", { dataFile, port, token }),
  stopHosting: () => invoke("settings:stopHost"),
  showDatabaseFile: () => invoke("settings:showFile"),
  copyText: (text) => invoke("settings:copy", { text }),
  onOpenSettings: (callback) => {
    const listener = () => callback()
    ipcRenderer.on("settings:open", listener)
    return () => ipcRenderer.removeListener("settings:open", listener)
  },
  listProjects: () => invoke("projects:list"),
  createProject: (name) => invoke("projects:create", { name }),
  renameProject: (id, name) => invoke("projects:rename", { id, name }),
  deleteProject: (id) => invoke("projects:delete", { id }),
  listPrograms: (projectId) => invoke("programs:list", { projectId }),
  createProgram: (projectId, name) =>
    invoke("programs:create", { projectId, name }),
  renameProgram: (id, name) => invoke("programs:rename", { id, name }),
  deleteProgram: (id) => invoke("programs:delete", { id }),
  listRoutines: (projectId) => invoke("routines:list", { projectId }),
  createRoutine: (projectId, name) =>
    invoke("routines:create", { projectId, name }),
  renameRoutine: (id, name) => invoke("routines:rename", { id, name }),
  deleteRoutine: (id) => invoke("routines:delete", { id }),
  listTypes: () => invoke("types:list"),
  createType: (name) => invoke("types:create", { name }),
  renameType: (id, name) => invoke("types:rename", { id, name }),
  deleteType: (id) => invoke("types:delete", { id }),
  listIssues: (projectId) => invoke("issues:list", { projectId }),
  createIssue: (input) => invoke("issues:create", input),
  updateIssue: (id, input) => invoke("issues:update", { id, ...input }),
  setIssueStatus: (id, status) => invoke("issues:setStatus", { id, status }),
  deleteIssue: (id) => invoke("issues:delete", { id }),
})
