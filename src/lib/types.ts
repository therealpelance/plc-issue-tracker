export type Project = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  issueCount: number
  openIssueCount: number
  overdueCount: number
  dueTodayCount: number
  folderId: string | null
  acdPath: string
}

export type AppUser = {
  id: string
  username: string
  fullName: string
  createdAt: string
  updatedAt: string
}

export type UserAccess = {
  canEdit: boolean
}

export type Folder = {
  id: string
  name: string
  system: boolean
  createdAt: string
  updatedAt: string
}

export type NamedOption = {
  id: string
  name: string
  builtin: boolean
  programId?: string | null
  programName?: string | null
}

export type IssueStatus = "open" | "resolved"

export type Priority = "low" | "medium" | "high" | "critical"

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
  priority: Priority
  dueDate: string | null
  claimedBy: string | null
  resolvedBy: string | null
  createdAt: string
  updatedAt: string
  timeTotalSeconds: number
  timeRunning: boolean
  timeStartedAt: string | null
  timeSessionSeconds: number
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
  priority: Priority
  dueDate: string | null
  assigneeId?: string | null
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

export type DatabaseSettings = {
  databasePath: string
  updatesFolder: string
  error: string | null
}

export type UpdateOffer = {
  version: string
  filePath: string
}

export type InstalledUpdate = {
  version: string
  previousVersion: string
  changes: { version: string; items: { text: string; indent: number }[] }[]
}

export type LogixImportResult = {
  programsAdded: number
  routinesAdded: number
  programsFound: number
  routinesFound: number
  project: Project
}

export type ReportOption = {
  id: string
  name: string
}

export type ReportProgram = ReportOption & {
  projectId: string
}

export type ReportRoutine = ReportProgram & {
  programId: string | null
}

export type ReportOptions = {
  editor: boolean
  projects: ReportOption[]
  programs: ReportProgram[]
  routines: ReportRoutine[]
  types: ReportOption[]
  users: AppUser[]
}

export type ReportFilters = {
  from: string
  to: string
  projectId: string | null
  programId: string | null
  routineId: string | null
  typeId: string | null
  programName: string | null
  routineName: string | null
  usernames: string[]
}

export type ResolvedReportRow = {
  id: string
  name: string
  projectName: string
  programName: string | null
  routineName: string | null
  typeName: string | null
  resolvedBy: string | null
  resolvedAt: string
  day: string
  totalSeconds: number
}

export type CountRow = {
  name: string
  count: number
}

export type TimeGroupRow = {
  name: string
  seconds: number
  totalSeconds: number
}

export type TimeIssueRow = {
  name: string
  projectName: string
  seconds: number
  totalSeconds: number
}

export type TimeLogRow = {
  id: string
  issueName: string
  projectName: string
  programName: string | null
  routineName: string | null
  typeName: string | null
  username: string
  startedAt: string
  endedAt: string | null
  seconds: number
  running: boolean
}

export type ReportResult = {
  editor: boolean
  resolvedCount: number
  ownSeconds: number
  totalSeconds: number
  resolved: ResolvedReportRow[]
  resolvedByDay: { day: string; count: number }[]
  resolvedByProject: CountRow[]
  resolvedByType: CountRow[]
  resolvedByProgram: CountRow[]
  resolvedByRoutine: CountRow[]
  resolvedByPerson: CountRow[]
  timeByDay: { day: string; seconds: number; totalSeconds: number }[]
  timeByIssue: TimeIssueRow[]
  timeByProject: TimeGroupRow[]
  timeByType: TimeGroupRow[]
  timeByProgram: TimeGroupRow[]
  timeByUser: { name: string; seconds: number }[]
  timeLog: TimeLogRow[]
}

export type IssueHubApi = {
  currentUser: () => Promise<ApiResult<string>>
  getDatabase: () => Promise<ApiResult<DatabaseSettings>>
  saveDatabase: (
    databasePath: string,
    updatesFolder: string
  ) => Promise<ApiResult<DatabaseSettings>>
  chooseDatabaseFile: () => Promise<ApiResult<string | null>>
  chooseUpdatesFolder: () => Promise<ApiResult<string | null>>
  showDatabaseFile: () => Promise<ApiResult<null>>
  copyText: (text: string) => Promise<ApiResult<null>>
  onOpenSettings: (callback: () => void) => () => void
  onOpenAppearance: (callback: () => void) => () => void
  onOpenUsers: (callback: () => void) => () => void
  onOpenHelp: (callback: () => void) => () => void
  onOpenReports: (callback: () => void) => () => void
  reportOptions: () => Promise<ApiResult<ReportOptions>>
  runReport: (filters: ReportFilters) => Promise<ApiResult<ReportResult>>
  listUsers: () => Promise<ApiResult<AppUser[]>>
  userAccess: () => Promise<ApiResult<UserAccess>>
  saveUsers: (
    users: { id: string; fullName: string }[]
  ) => Promise<ApiResult<AppUser[]>>
  deleteUser: (id: string) => Promise<ApiResult<AppUser[]>>
  listProjects: () => Promise<ApiResult<Project[]>>
  createProject: (name: string) => Promise<ApiResult<Project>>
  renameProject: (id: string, name: string) => Promise<ApiResult<Project>>
  deleteProject: (id: string) => Promise<ApiResult<null>>
  moveProject: (
    id: string,
    folderId: string | null
  ) => Promise<ApiResult<Project>>
  chooseAcdFile: (acdPath: string) => Promise<ApiResult<string | null>>
  setProjectAcd: (id: string, acdPath: string) => Promise<ApiResult<Project>>
  importLogixProject: (
    id: string,
    acdPath: string
  ) => Promise<ApiResult<LogixImportResult>>
  listFolders: () => Promise<ApiResult<Folder[]>>
  createFolder: (name: string) => Promise<ApiResult<Folder>>
  renameFolder: (id: string, name: string) => Promise<ApiResult<Folder>>
  deleteFolder: (id: string) => Promise<ApiResult<null>>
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
    programId: string,
    name: string
  ) => Promise<ApiResult<NamedOption>>
  renameRoutine: (id: string, name: string) => Promise<ApiResult<NamedOption>>
  assignRoutine: (
    id: string,
    programId: string
  ) => Promise<ApiResult<NamedOption>>
  deleteRoutine: (id: string) => Promise<ApiResult<null>>
  listTypes: () => Promise<ApiResult<NamedOption[]>>
  createType: (name: string) => Promise<ApiResult<NamedOption>>
  renameType: (id: string, name: string) => Promise<ApiResult<NamedOption>>
  deleteType: (id: string) => Promise<ApiResult<null>>
  listIssues: (projectId: string) => Promise<ApiResult<Issue[]>>
  listClaimedIssues: () => Promise<ApiResult<Issue[]>>
  createIssue: (input: IssueInput) => Promise<ApiResult<Issue>>
  updateIssue: (id: string, input: IssueInput) => Promise<ApiResult<Issue>>
  setIssueStatus: (id: string, status: IssueStatus) => Promise<ApiResult<Issue>>
  claimIssue: (id: string) => Promise<ApiResult<Issue>>
  assignIssue: (id: string, userId: string) => Promise<ApiResult<Issue>>
  releaseIssue: (id: string) => Promise<ApiResult<Issue>>
  deleteIssue: (id: string) => Promise<ApiResult<null>>
  startIssueTimer: (id: string) => Promise<ApiResult<Issue>>
  pauseIssueTimer: (id: string) => Promise<ApiResult<Issue>>
  checkForUpdate: () => Promise<ApiResult<UpdateOffer | null>>
  installUpdate: () => Promise<ApiResult<UpdateOffer>>
  installedUpdate: () => Promise<ApiResult<InstalledUpdate | null>>
  acknowledgeUpdate: () => Promise<ApiResult<null>>
  onUpdateOffer: (callback: (offer: UpdateOffer | null) => void) => () => void
}

declare global {
  interface Window {
    issuehub?: IssueHubApi
  }
}
