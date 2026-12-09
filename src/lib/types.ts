export type Project = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  issueCount: number
  openIssueCount: number
}

export type NamedOption = {
  id: string
  name: string
  builtin: boolean
}

export type IssueStatus = "open" | "resolved"

export type Issue = {
  id: string
  projectId: string
  name: string
  description: string
  programId: string | null
  programName: string | null
  routineId: string | null
  routineName: string | null
  rung: string
  typeId: string
  typeName: string | null
  status: IssueStatus
  createdAt: string
  updatedAt: string
}

export type IssueInput = {
  projectId: string
  name: string
  description: string
  programId: string | null
  routineId: string | null
  rung: string
  typeId: string
  status: IssueStatus
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

export type DatabaseSettings = {
  serverUrl: string
  token: string
  hosting: boolean
  serverRunning: boolean
  hostToken: string
  dataFile: string
  port: number
  shareUrls: string[]
}

export type RungbookApi = {
  getConnection: () => Promise<ApiResult<DatabaseSettings>>
  saveConnection: (
    serverUrl: string,
    token: string
  ) => Promise<ApiResult<DatabaseSettings>>
  chooseDatabaseFile: () => Promise<ApiResult<string | null>>
  startHosting: (
    dataFile: string,
    port: number,
    token: string
  ) => Promise<ApiResult<DatabaseSettings>>
  stopHosting: () => Promise<ApiResult<DatabaseSettings>>
  showDatabaseFile: () => Promise<ApiResult<null>>
  copyText: (text: string) => Promise<ApiResult<null>>
  onOpenSettings: (callback: () => void) => () => void
  listProjects: () => Promise<ApiResult<Project[]>>
  createProject: (name: string) => Promise<ApiResult<Project>>
  renameProject: (id: string, name: string) => Promise<ApiResult<Project>>
  deleteProject: (id: string) => Promise<ApiResult<null>>
  listPrograms: (projectId: string) => Promise<ApiResult<NamedOption[]>>
  createProgram: (
    projectId: string,
    name: string
  ) => Promise<ApiResult<NamedOption>>
  renameProgram: (id: string, name: string) => Promise<ApiResult<NamedOption>>
  deleteProgram: (id: string) => Promise<ApiResult<null>>
  listRoutines: (projectId: string) => Promise<ApiResult<NamedOption[]>>
  createRoutine: (
    projectId: string,
    name: string
  ) => Promise<ApiResult<NamedOption>>
  renameRoutine: (id: string, name: string) => Promise<ApiResult<NamedOption>>
  deleteRoutine: (id: string) => Promise<ApiResult<null>>
  listTypes: () => Promise<ApiResult<NamedOption[]>>
  createType: (name: string) => Promise<ApiResult<NamedOption>>
  renameType: (id: string, name: string) => Promise<ApiResult<NamedOption>>
  deleteType: (id: string) => Promise<ApiResult<null>>
  listIssues: (projectId: string) => Promise<ApiResult<Issue[]>>
  createIssue: (input: IssueInput) => Promise<ApiResult<Issue>>
  updateIssue: (id: string, input: IssueInput) => Promise<ApiResult<Issue>>
  setIssueStatus: (id: string, status: IssueStatus) => Promise<ApiResult<Issue>>
  deleteIssue: (id: string) => Promise<ApiResult<null>>
}

declare global {
  interface Window {
    rungbook?: RungbookApi
  }
}
