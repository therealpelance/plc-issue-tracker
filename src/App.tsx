import { useEffect, useMemo, useRef, useState } from "react"
import { version } from "../package.json"
import type { ReactNode } from "react"
import { BarChart3, ChevronRight, Database, Palette, Pencil, Plus, Tags, Trash2 } from "lucide-react"
import { cn } from "cn"
import { AppearanceDialog } from "@/components/appearance-dialog"
import { HelpDialog } from "@/components/help-dialog"
import { AssignDialog } from "@/components/assign-dialog"
import { UsersDialog } from "@/components/users-dialog"
import { DatabaseDialog } from "@/components/database-dialog"
import { UpdateNotice } from "@/components/update-notice"
import { LadderMark } from "@/components/ladder-mark"
import {
  IssueDialog,
  draftFromIssue,
  emptyDraft,
  type IssueDraft,
} from "@/components/issue-dialog"
import { NameDialog } from "@/components/name-dialog"
import { ProjectSettingsDialog } from "@/components/project-settings-dialog"
import { ProjectSidebar } from "@/components/project-sidebar"
import { ReportsView } from "@/components/reports-view"
import { OptionsDialog } from "@/components/options-dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { unwrap } from "@/lib/api"
import { applyTheme, storedTheme, type ThemeId } from "@/lib/themes"
import {
  dueAttention,
  formatDueDate,
  priorityLabel,
  type DueAttention,
} from "@/lib/dates"
import { formatDate, messageOf } from "@/lib/format"
import {
  sortDirectionLabel,
  sortIssues,
  type IssueSort,
} from "@/lib/sort-issues"
import type {
  DatabaseSettings,
  InstalledUpdate,
  UpdateOffer,
  Folder,
  Issue,
  UserAccess,
  IssueInput,
  IssueStatus,
  NamedOption,
  Project,
  IssueHubApi,
} from "@/lib/types"

type StatusFilter = "all" | IssueStatus
type NameRequest =
  | { mode: "create" }
  | { mode: "rename"; id: string; initial: string }
  | { mode: "create-folder" }
  | { mode: "rename-folder"; id: string; initial: string }

export default function App() {
  const api = window.issuehub
  if (!api) return <DesktopOnly />
  return <Tracker api={api} />
}

function DesktopOnly() {
  return (
    <main className="flex h-svh items-center justify-center bg-background p-8">
      <div className="max-w-md">
        <LadderMark className="mb-4 size-8 text-rung" />
        <h1 className="text-xl font-medium">IssueHub runs as a desktop app</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Start it with <span className="font-mono">npm run dev</span>, or
          install a build from <span className="font-mono">npm run dist</span>.
          Each computer opens the same database file in a shared folder.
        </p>
      </div>
    </main>
  )
}

function Tracker({ api }: { api: IssueHubApi }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [projectId, setProjectId] = useState<string | null>(null)
  const [view, setView] = useState<"project" | "claims" | "reports">("project")
  const [claimsLoaded, setClaimsLoaded] = useState(false)
  const [programs, setPrograms] = useState<NamedOption[]>([])
  const [routines, setRoutines] = useState<NamedOption[]>([])
  const [types, setTypes] = useState<NamedOption[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [pendingTimerId, setPendingTimerId] = useState<string | null>(null)
  const [booting, setBooting] = useState(true)
  const [bootError, setBootError] = useState<string | null>(null)
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [detailVersion, setDetailVersion] = useState(0)
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [typeFilter, setTypeFilter] = useState("all")
  const [programFilter, setProgramFilter] = useState("all")
  const [routineFilter, setRoutineFilter] = useState("all")
  const [sortKey, setSortKey] = useState<IssueSort>("recent")
  const [sortAscending, setSortAscending] = useState(false)
  const [resolvedOpen, setResolvedOpen] = useState(true)
  const [nameRequest, setNameRequest] = useState<NameRequest | null>(null)
  const [settingsProjectId, setSettingsProjectId] = useState<string | null>(null)
  const [deleteProjectId, setDeleteProjectId] = useState<string | null>(null)
  const [deleteFolder, setDeleteFolder] = useState<Folder | null>(null)
  const [programsOpen, setProgramsOpen] = useState(false)
  const [routinesOpen, setRoutinesOpen] = useState(false)
  const [typesOpen, setTypesOpen] = useState(false)
  const [issueOpen, setIssueOpen] = useState(false)
  const [editing, setEditing] = useState<Issue | null>(null)
  const [draft, setDraft] = useState<IssueDraft | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null)
  const [pendingClaimId, setPendingClaimId] = useState<string | null>(null)
  const [assigning, setAssigning] = useState<Issue | null>(null)
  const [currentUser, setCurrentUser] = useState<string | null>(null)
  const [connection, setConnection] = useState<DatabaseSettings | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [updateOffer, setUpdateOffer] = useState<UpdateOffer | null>(null)
  const [updatePromptOpen, setUpdatePromptOpen] = useState(false)
  const [postponedVersion, setPostponedVersion] = useState<string | null>(null)
  const [updateMessage, setUpdateMessage] = useState<string | null>(null)
  const [updateBusy, setUpdateBusy] = useState(false)
  const [installedUpdate, setInstalledUpdate] = useState<InstalledUpdate | null>(null)
  const postponedVersionRef = useRef<string | null>(null)
  const installedRef = useRef<InstalledUpdate | null>(null)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [usersOpen, setUsersOpen] = useState(false)
  const [userAccess, setUserAccess] = useState<UserAccess>({ canEdit: false })
  const [themeId, setThemeId] = useState<ThemeId>(storedTheme)
  const loadedOnce = useRef(false)

  useEffect(() => {
    let cancelled = false
    void unwrap(api.getDatabase()).then((next) => {
      if (cancelled) return
      setConnection(next)
      if (!next.databasePath || next.error) {
        setBooting(false)
        if (!next.databasePath) setSettingsOpen(true)
        if (next.error) setBootError(next.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [api])

  useEffect(() => api.onOpenSettings(() => setSettingsOpen(true)), [api])
  useEffect(() => api.onOpenAppearance(() => setAppearanceOpen(true)), [api])
  useEffect(() => api.onOpenUsers(() => setUsersOpen(true)), [api])
  useEffect(() => api.onOpenHelp(() => setHelpOpen(true)), [api])
  useEffect(() => api.onOpenReports(() => showReports()), [api])

  useEffect(() => {
    if (!connection?.databasePath || connection.error) return
    let cancelled = false
    void api.userAccess().then((result) => {
      if (cancelled || !result.ok) return
      setUserAccess(result.data)
    })
    return () => {
      cancelled = true
    }
  }, [api, connection?.databasePath, connection?.error])

  useEffect(() => {
    let cancelled = false
    let unsubscribe = () => {}
    function apply(offer: UpdateOffer | null) {
      if (cancelled) return
      setUpdateOffer(offer)
      if (!offer || installedRef.current) {
        setUpdatePromptOpen(false)
        return
      }
      setUpdatePromptOpen(postponedVersionRef.current !== offer.version)
    }
    void (async () => {
      const installed = await api.installedUpdate()
      if (cancelled) return
      if (installed.ok && installed.data) {
        installedRef.current = installed.data
        setInstalledUpdate(installed.data)
      }
      unsubscribe = api.onUpdateOffer(apply)
      const result = await api.checkForUpdate()
      if (!cancelled && result.ok) apply(result.data)
    })()
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [api])

  useEffect(() => {
    let cancelled = false
    void unwrap(api.currentUser())
      .then((name) => {
        if (!cancelled) setCurrentUser(name)
      })
      .catch((error: unknown) => {
        if (!cancelled) setBanner(messageOf(error))
      })
    return () => {
      cancelled = true
    }
  }, [api])

  useEffect(() => {
    if (!connection?.databasePath || connection.error) return
    const tick = () => {
      if (document.hidden) return
      setDetailVersion((current) => current + 1)
    }
    const timer = window.setInterval(tick, 8000)
    window.addEventListener("focus", tick)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", tick)
    }
  }, [connection?.databasePath, connection?.error])

  useEffect(() => {
    if (!connection?.databasePath || connection.error) return
    let cancelled = false
    void Promise.all([
      unwrap(api.listProjects()),
      unwrap(api.listFolders()),
      unwrap(api.listTypes()),
    ])
      .then(([nextProjects, nextFolders, nextTypes]) => {
        if (cancelled) return
        loadedOnce.current = true
        setProjects(nextProjects)
        setFolders(nextFolders)
        setTypes(nextTypes)
        setProjectId((current) => {
          if (
            current &&
            nextProjects.some((project) => project.id === current)
          ) {
            return current
          }
          return nextProjects[0]?.id ?? null
        })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const text = messageOf(error)
        if (loadedOnce.current) setBanner(text)
        else setBootError(text)
      })
      .finally(() => {
        if (!cancelled) setBooting(false)
      })
    return () => {
      cancelled = true
    }
  }, [api, connection?.databasePath, connection?.error, detailVersion])

  useEffect(() => {
    if (view !== "project" || !projectId) return
    let cancelled = false
    const requestedId = projectId
    void Promise.all([
      unwrap(api.listPrograms(requestedId)),
      unwrap(api.listRoutines(requestedId)),
      unwrap(api.listIssues(requestedId)),
    ])
      .then(([nextPrograms, nextRoutines, nextIssues]) => {
        if (cancelled) return
        setPrograms(nextPrograms)
        setRoutines(nextRoutines)
        setIssues(nextIssues)
        setBanner(null)
        setLoadedProjectId(requestedId)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setPrograms([])
        setRoutines([])
        setIssues([])
        setBanner(messageOf(error))
        setLoadedProjectId(requestedId)
      })
    return () => {
      cancelled = true
    }
  }, [api, projectId, detailVersion, view])

  useEffect(() => {
    if (view !== "claims") return
    let cancelled = false
    void unwrap(api.listClaimedIssues())
      .then((nextIssues) => {
        if (cancelled) return
        setIssues(nextIssues)
        setBanner(null)
        setClaimsLoaded(true)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setIssues([])
        setBanner(messageOf(error))
        setClaimsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [api, detailVersion, view])

  const project = projects.find((item) => item.id === projectId) ?? null

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return issues.filter((issue) => {
      if (view === "claims" && issue.status !== "open") return false
      if (view !== "claims" && statusFilter !== "all" && issue.status !== statusFilter) {
        return false
      }
      if (typeFilter !== "all" && issue.typeId !== typeFilter) return false
      if (programFilter !== "all" && issue.programId !== programFilter) {
        return false
      }
      if (routineFilter !== "all" && issue.routineId !== routineFilter) {
        return false
      }
      if (!needle) return true
      const haystack = [
        issue.name,
        issue.description,
        issue.rung,
        issue.programName ?? "",
        issue.routineName ?? "",
        issue.typeName ?? "",
        priorityLabel(issue.priority),
        formatDueDate(issue.dueDate),
        view === "claims"
          ? (projects.find((item) => item.id === issue.projectId)?.name ?? "")
          : "",
      ]
        .join("\n")
        .toLowerCase()
      return haystack.includes(needle)
    })
  }, [
    issues,
    programFilter,
    projects,
    query,
    routineFilter,
    statusFilter,
    typeFilter,
    view,
  ])

  const openIssues = useMemo(
    () =>
      sortIssues(
        filtered.filter((issue) => issue.status === "open"),
        sortKey,
        sortAscending
      ),
    [filtered, sortAscending, sortKey]
  )
  const resolvedIssues = useMemo(
    () =>
      sortIssues(
        filtered.filter((issue) => issue.status === "resolved"),
        sortKey,
        sortAscending
      ),
    [filtered, sortAscending, sortKey]
  )

  const openCount = issues.filter((issue) => issue.status === "open").length
  const resolvedCount = issues.length - openCount

  function selectProject(id: string) {
    const sameProject = id === projectId && view === "project"
    setView("project")
    if (sameProject) return
    setProjectId(id)
    setPrograms([])
    setRoutines([])
    setIssues([])
    setQuery("")
    setStatusFilter("all")
    setTypeFilter("all")
    setProgramFilter("all")
    setRoutineFilter("all")
    setSortKey("recent")
    setSortAscending(false)
    setBanner(null)
  }

  function showReports() {
    setView("reports")
    setBanner(null)
  }

  function showClaims() {
    if (view === "claims") return
    setView("claims")
    setClaimsLoaded(false)
    setIssues([])
    setQuery("")
    setStatusFilter("all")
    setTypeFilter("all")
    setProgramFilter("all")
    setRoutineFilter("all")
    setBanner(null)
  }

  function refresh() {
    setDetailVersion((version) => version + 1)
  }

  function openCreate() {
    if (!project || types.length === 0) return
    setEditing(null)
    setDraft(emptyDraft(types))
    setFormKey((key) => key + 1)
    setIssueOpen(true)
  }

  async function openEdit(issue: Issue) {
    if (view === "claims") {
      try {
        const [nextPrograms, nextRoutines] = await Promise.all([
          unwrap(api.listPrograms(issue.projectId)),
          unwrap(api.listRoutines(issue.projectId)),
        ])
        setPrograms(nextPrograms)
        setRoutines(nextRoutines)
      } catch (error) {
        setBanner(messageOf(error))
        return
      }
    }
    setEditing(issue)
    setDraft(draftFromIssue(issue))
    setFormKey((key) => key + 1)
    setIssueOpen(true)
  }

  async function saveIssue(input: Omit<IssueInput, "projectId">) {
    const targetProjectId = editing?.projectId ?? project?.id
    if (!targetProjectId) return
    const payload = { ...input, projectId: targetProjectId }
    if (editing) await unwrap(api.updateIssue(editing.id, payload))
    else await unwrap(api.createIssue(payload))
    refresh()
  }

  async function removeIssue() {
    if (!editing) return
    await unwrap(api.deleteIssue(editing.id))
    refresh()
  }

  async function toggleClaim(issue: Issue) {
    setPendingClaimId(issue.id)
    setBanner(null)
    try {
      if (issue.claimedBy) {
        await unwrap(api.releaseIssue(issue.id))
      } else {
        await unwrap(api.claimIssue(issue.id))
      }
      refresh()
    } catch (error) {
      setBanner(messageOf(error))
    } finally {
      setPendingClaimId(null)
    }
  }

  useEffect(() => {
    if (!issues.some((issue) => issue.timeRunning)) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [issues])

  async function toggleTimer(issue: Issue) {
    setPendingTimerId(issue.id)
    setBanner(null)
    try {
      if (issue.timeRunning) await unwrap(api.pauseIssueTimer(issue.id))
      else await unwrap(api.startIssueTimer(issue.id))
      setNowMs(Date.now())
      refresh()
    } catch (error) {
      setBanner(messageOf(error))
    } finally {
      setPendingTimerId(null)
    }
  }

  async function toggleStatus(issue: Issue) {
    setPendingStatusId(issue.id)
    setBanner(null)
    try {
      const updated = await unwrap(
        api.setIssueStatus(
          issue.id,
          issue.status === "open" ? "resolved" : "open"
        )
      )
      setIssues((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      )
      refresh()
    } catch (error) {
      setBanner(messageOf(error))
    } finally {
      setPendingStatusId(null)
    }
  }

  async function submitName(name: string) {
    if (!nameRequest) return
    if (nameRequest.mode === "create") {
      const created = await unwrap(api.createProject(name))
      setProjectId(created.id)
      setPrograms([])
      setRoutines([])
      setIssues([])
    } else if (nameRequest.mode === "rename") {
      await unwrap(api.renameProject(nameRequest.id, name))
    } else if (nameRequest.mode === "create-folder") {
      await unwrap(api.createFolder(name))
    } else {
      await unwrap(api.renameFolder(nameRequest.id, name))
    }
    refresh()
  }

  async function moveProject(id: string, folderId: string | null) {
    setProjects((current) =>
      current.map((project) =>
        project.id === id ? { ...project, folderId } : project
      )
    )
    setBanner(null)
    try {
      await unwrap(api.moveProject(id, folderId))
    } catch (error) {
      setBanner(messageOf(error))
    }
    refresh()
  }

  async function removeFolder() {
    if (!deleteFolder) return
    await unwrap(api.deleteFolder(deleteFolder.id))
    setDeleteFolder(null)
    refresh()
  }

  async function removeProject() {
    if (!deleteProjectId) return
    await unwrap(api.deleteProject(deleteProjectId))
    if (deleteProjectId === projectId) setProjectId(null)
    setDeleteProjectId(null)
    refresh()
  }

  function acknowledgeInstalled() {
    installedRef.current = null
    setInstalledUpdate(null)
    void api.acknowledgeUpdate()
    if (updateOffer && postponedVersionRef.current !== updateOffer.version) {
      setUpdatePromptOpen(true)
    }
  }

  function postponeUpdate() {
    if (!updateOffer) return
    postponedVersionRef.current = updateOffer.version
    setPostponedVersion(updateOffer.version)
    setUpdatePromptOpen(false)
    setUpdateMessage(null)
  }

  async function installUpdate() {
    if (updateBusy) return
    setUpdateBusy(true)
    setUpdateMessage(null)
    try {
      const result = await api.installUpdate()
      if (!result.ok) {
        setUpdateMessage(result.error)
        setUpdateBusy(false)
      }
    } catch (error) {
      setUpdateMessage(messageOf(error))
      setUpdateBusy(false)
    }
  }

  function applyConnection(next: DatabaseSettings) {
    setConnection(next)
    setSettingsOpen(false)
    setBanner(null)
    setBootError(null)
    setProjects([])
    setFolders([])
    setProjectId(null)
    setPrograms([])
    setRoutines([])
    setIssues([])
    setLoadedProjectId(null)
    loadedOnce.current = false
    if (!next.databasePath || next.error) {
      setBooting(false)
      if (next.error) setBootError(next.error)
      return
    }
    setBooting(true)
    refresh()
  }

  const appearanceDialog = appearanceOpen ? (
    <AppearanceDialog
      themeId={themeId}
      onOpenChange={setAppearanceOpen}
      onChange={(id) => setThemeId(applyTheme(id))}
    />
  ) : null

  const helpDialog = helpOpen ? (
    <HelpDialog onOpenChange={setHelpOpen} />
  ) : null

  const usersDialog = usersOpen ? (
    <UsersDialog
      api={api}
      access={userAccess}
      onOpenChange={setUsersOpen}
      onAccess={setUserAccess}
    />
  ) : null

  const updateNotice = (
    <UpdateNotice
      offer={updateOffer}
      promptOpen={updatePromptOpen}
      postponedVersion={postponedVersion}
      message={updateMessage}
      busy={updateBusy}
      installed={installedUpdate}
      onPostpone={postponeUpdate}
      onInstall={() => void installUpdate()}
      onAcknowledge={acknowledgeInstalled}
    />
  )

  const settingsDialog =
    settingsOpen && connection ? (
      <DatabaseDialog
        api={api}
        open
        settings={connection}
        onOpenChange={setSettingsOpen}
        onApply={applyConnection}
      />
    ) : null

  if (!connection) {
    return (
      <div className="flex h-svh flex-col bg-background">
        {updateNotice}
        <ScreenMessage title="Opening IssueHub" user={currentUser}>
          Checking which database this computer uses.
        </ScreenMessage>
        {usersDialog}
        {helpDialog}
      </div>
    )
  }

  if (!connection.databasePath) {
    return (
      <div className="flex h-svh flex-col bg-background">
        {updateNotice}
        <ScreenMessage title="Choose a database" user={currentUser}>
          Put the database file in a shared folder on the company server, then
          enter that path here. Every installed copy opens that same file, and
          it stays available when no other computer is running IssueHub.
          <Button className="mt-4" onClick={() => setSettingsOpen(true)}>
            Database settings
          </Button>
        </ScreenMessage>
        {appearanceDialog}
        {usersDialog}
        {helpDialog}
        {settingsDialog}
      </div>
    )
  }

  if (booting && projects.length === 0 && !bootError) {
    return (
      <div className="flex h-svh flex-col bg-background">
        {updateNotice}
        <ScreenMessage title="Opening your projects" user={currentUser}>
          IssueHub is opening the shared database.
        </ScreenMessage>
        {appearanceDialog}
        {usersDialog}
        {helpDialog}
        {settingsDialog}
      </div>
    )
  }

  if (bootError && projects.length === 0) {
    return (
      <div className="flex h-svh flex-col bg-background">
        {updateNotice}
        <ScreenMessage title="Could not open the database" user={currentUser}>
          {bootError}
          <div className="mt-4 flex gap-2">
            <Button
              onClick={() => {
                setBootError(null)
                setBooting(true)
                refresh()
              }}
            >
              Try again
            </Button>
            <Button variant="outline" onClick={() => setSettingsOpen(true)}>
              Database settings
            </Button>
          </div>
        </ScreenMessage>
        {appearanceDialog}
        {usersDialog}
        {helpDialog}
        {settingsDialog}
      </div>
    )
  }

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background text-foreground">
      {updateNotice}
      <div className="flex min-h-0 flex-1 overflow-hidden">
      <aside className="flex w-72 shrink-0 flex-col bg-sidebar text-sidebar-foreground">
        <div className="flex items-center gap-3 px-4 py-4">
          <span className="flex size-9 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-primary">
            <LadderMark className="size-5" />
          </span>
          <div>
            <div className="flex items-baseline gap-1.5">
              <div className="text-sm font-semibold tracking-tight">IssueHub</div>
              <div className="text-[11px] font-normal text-sidebar-foreground/45">
                {version}
              </div>
            </div>
            <div className="text-xs text-sidebar-foreground/70">
              PLC logic issues
            </div>
            <div className="text-xs text-sidebar-foreground/80">
              {currentUser
                ? `Logged in as ${accountName(currentUser)}`
                : "Reading login…"}
            </div>
          </div>
        </div>
        <ProjectSidebar
          projects={projects}
          folders={folders}
          projectId={view === "project" ? projectId : null}
          claimsActive={view === "claims"}
          onSelectProject={selectProject}
          onShowClaims={showClaims}
          onCreateProject={() => setNameRequest({ mode: "create" })}
          onCreateFolder={() => setNameRequest({ mode: "create-folder" })}
          onRenameFolder={(folder) =>
            setNameRequest({
              mode: "rename-folder",
              id: folder.id,
              initial: folder.name,
            })
          }
          onDeleteFolder={setDeleteFolder}
          onMoveProject={(id, folderId) => void moveProject(id, folderId)}
          onOpenSettings={(item) => setSettingsProjectId(item.id)}
        />
        <Separator className="bg-sidebar-border" />
        <div className="space-y-1 p-3">
          <Button
            variant="ghost"
            aria-pressed={view === "reports"}
            className={
              view === "reports"
                ? "w-full justify-start bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent"
                : "w-full justify-start text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            }
            onClick={showReports}
          >
            <BarChart3 />
            Reports
          </Button>
          <Button
            variant="ghost"
            className="w-full justify-start text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            onClick={() => setTypesOpen(true)}
          >
            <Tags />
            Issue types
          </Button>
          <Button
            variant="ghost"
            className="w-full justify-start text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            onClick={() => setAppearanceOpen(true)}
          >
            <Palette />
            Appearance
          </Button>
          <Button
            variant="ghost"
            className="w-full justify-start text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            onClick={() => setSettingsOpen(true)}
          >
            <Database />
            Database
          </Button>
          <p
            className="px-2.5 text-xs leading-relaxed text-sidebar-foreground/60"
            title={connection.databasePath}
          >
            <span className="block truncate">{connection.databasePath}</span>
          </p>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {banner ? (
          <div
            className="border-b border-destructive/30 bg-destructive/10 px-5 py-2 text-sm text-destructive"
            role="alert"
          >
            {banner}
          </div>
        ) : null}
        {view === "reports" ? (
          <ReportsView api={api} />
        ) : view === "claims" ? (
          <ClaimsView
            projects={projects}
            issues={issues}
            loaded={claimsLoaded}
            filtered={filtered}
            sortKey={sortKey}
            sortAscending={sortAscending}
            query={query}
            typeFilter={typeFilter}
            types={types}
            currentUser={currentUser}
            canEdit={userAccess.canEdit}
            pendingClaimId={pendingClaimId}
            pendingStatusId={pendingStatusId}
            pendingTimerId={pendingTimerId}
            nowMs={nowMs}
            onQuery={setQuery}
            onTypeFilter={setTypeFilter}
            onSortKey={(next) => {
              setSortKey(next)
              setSortAscending(next !== "recent")
            }}
            onToggleSort={() => setSortAscending((current) => !current)}
            onOpenProject={selectProject}
            onEdit={(issue) => void openEdit(issue)}
            onClaim={(issue) => void toggleClaim(issue)}
            onAssign={setAssigning}
            onToggleStatus={(issue) => void toggleStatus(issue)}
            onToggleTimer={(issue) => void toggleTimer(issue)}
          />
        ) : !project ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <div className="max-w-md">
              <h1 className="text-2xl font-medium tracking-tight">
                No projects yet
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                A project is one machine, line, or controller. Each project
                starts with empty program and routine lists. Names you add there
                are available on every issue in that project.
              </p>
              <Button
                className="mt-5"
                onClick={() => setNameRequest({ mode: "create" })}
              >
                <Plus />
                New project
              </Button>
            </div>
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <h1 className="truncate text-xl font-medium tracking-tight">
                    {project.name}
                  </h1>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Rename ${project.name}`}
                    onClick={() =>
                      setNameRequest({
                        mode: "rename",
                        id: project.id,
                        initial: project.name,
                      })
                    }
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:text-destructive"
                    aria-label={`Delete ${project.name}`}
                    onClick={() => setDeleteProjectId(project.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground">
                  {openCount} open · {issues.length}{" "}
                  {issues.length === 1 ? "issue" : "issues"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setProgramsOpen(true)}>
                  Programs
                  <span className="font-mono text-xs text-muted-foreground">
                    {programs.length}
                  </span>
                </Button>
                <Button variant="outline" onClick={() => setRoutinesOpen(true)}>
                  Routines
                  <span className="font-mono text-xs text-muted-foreground">
                    {routines.length}
                  </span>
                </Button>
                <Button onClick={openCreate} disabled={types.length === 0}>
                  <Plus />
                  New issue
                </Button>
              </div>
            </header>

            <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
              <Input
                value={query}
                placeholder="Search issues, rungs, programs"
                aria-label="Search issues"
                className="w-full max-w-xs"
                onChange={(event) => setQuery(event.target.value)}
              />
              <div className="flex rounded-lg bg-muted p-0.5">
                {(
                  [
                    ["all", `All ${issues.length}`],
                    ["open", `Open ${openCount}`],
                    ["resolved", `Resolved ${resolvedCount}`],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium",
                      statusFilter === value
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground"
                    )}
                    onClick={() => {
                      setStatusFilter(value)
                      if (value === "resolved") setResolvedOpen(true)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <FilterSelect
                label="Type"
                value={typeFilter}
                onChange={setTypeFilter}
                options={types}
              />
              {programs.length > 0 ? (
                <FilterSelect
                  label="Program"
                  value={programFilter}
                  onChange={setProgramFilter}
                  options={programs}
                />
              ) : null}
              {routines.length > 0 ? (
                <FilterSelect
                  label="Routine"
                  value={routineFilter}
                  onChange={setRoutineFilter}
                  options={routines.map((routine) => ({
                    ...routine,
                    name: routineFilterLabel(routine, routines),
                  }))}
                />
              ) : null}
              <div className="ml-4 flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Sort by:</span>
                <Select
                  value={sortKey}
                  onValueChange={(value) => {
                    const next = value as IssueSort
                    setSortKey(next)
                    setSortAscending(next !== "recent")
                  }}
                >
                  <SelectTrigger className="w-36" aria-label="Sort by">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="recent">Recent</SelectItem>
                    <SelectItem value="type">Type</SelectItem>
                    <SelectItem value="program">Program</SelectItem>
                    <SelectItem value="routine">Routine</SelectItem>
                    <SelectItem value="rung">Rung</SelectItem>
                    <SelectItem value="status">Status</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Reverse sort order"
                  onClick={() => setSortAscending((current) => !current)}
                >
                  {sortDirectionLabel(sortKey, sortAscending)}
                </Button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              {loadedProjectId !== project.id ? (
                <p className="px-5 py-8 text-sm text-muted-foreground">
                  Loading issues…
                </p>
              ) : issues.length === 0 ? (
                <div className="mx-auto max-w-lg px-5 py-16">
                  <h2 className="text-lg font-medium">
                    No issues on {project.name}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    Program and routine lists start empty. Add the names this
                    project uses, then log a rung. Those names show up on every
                    issue in this project only.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setProgramsOpen(true)}
                    >
                      Add a program
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setRoutinesOpen(true)}
                    >
                      Add a routine
                    </Button>
                    <Button onClick={openCreate}>New issue</Button>
                  </div>
                </div>
              ) : filtered.length === 0 ? (
                <p className="px-5 py-8 text-sm text-muted-foreground">
                  No issues match these filters.
                </p>
              ) : (
                <>
                  {statusFilter !== "resolved" ? (
                    <div className="min-h-0 flex-1 overflow-y-auto">
                      {openIssues.length === 0 ? (
                        <p className="px-5 py-8 text-sm text-muted-foreground">
                          {issues.some((issue) => issue.status === "open")
                            ? "No open issues match these filters."
                            : "No open issues."}
                        </p>
                      ) : (
                        <ul>
                          {openIssues.map((issue) => (
                            <IssueRow
                              key={issue.id}
                              issue={issue}
                              currentUser={currentUser}
                              canEdit={userAccess.canEdit}
                              pendingClaimId={pendingClaimId}
                              pendingStatusId={pendingStatusId}
                              pendingTimerId={pendingTimerId}
                              nowMs={nowMs}
                              onEdit={() => void openEdit(issue)}
                              onClaim={() => void toggleClaim(issue)}
                              onAssign={() => setAssigning(issue)}
                              onToggleStatus={() => void toggleStatus(issue)}
                              onToggleTimer={() => void toggleTimer(issue)}
                            />
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                  {statusFilter !== "open" && resolvedIssues.length > 0 ? (
                    <section
                      className={cn(
                        "flex min-h-0 flex-col border-t bg-muted/40",
                        statusFilter === "resolved" && "flex-1"
                      )}
                    >
                      <button
                        type="button"
                        className="flex w-full shrink-0 items-center gap-2 px-5 py-2.5 text-left text-sm font-medium"
                        aria-expanded={resolvedOpen}
                        onClick={() => setResolvedOpen((current) => !current)}
                      >
                        <ChevronRight
                          className={cn(
                            "size-4 text-muted-foreground transition-transform",
                            resolvedOpen && "rotate-90"
                          )}
                        />
                        Resolved
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {resolvedIssues.length}
                        </span>
                      </button>
                      {resolvedOpen ? (
                        <ul
                          className={cn(
                            "overflow-y-auto",
                            statusFilter === "resolved"
                              ? "min-h-0 flex-1"
                              : "max-h-80"
                          )}
                        >
                          {resolvedIssues.map((issue) => (
                            <IssueRow
                              key={issue.id}
                              issue={issue}
                              currentUser={currentUser}
                              canEdit={userAccess.canEdit}
                              pendingClaimId={pendingClaimId}
                              pendingStatusId={pendingStatusId}
                              pendingTimerId={pendingTimerId}
                              nowMs={nowMs}
                              onEdit={() => void openEdit(issue)}
                              onClaim={() => void toggleClaim(issue)}
                              onAssign={() => setAssigning(issue)}
                              onToggleStatus={() => void toggleStatus(issue)}
                              onToggleTimer={() => void toggleTimer(issue)}
                            />
                          ))}
                        </ul>
                      ) : null}
                    </section>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}
      </main>
      </div>

      {settingsProjectId && projects.some((item) => item.id === settingsProjectId) ? (
        <ProjectSettingsDialog
          key={settingsProjectId}
          api={api}
          project={projects.find((item) => item.id === settingsProjectId) as Project}
          onOpenChange={(open) => {
            if (!open) setSettingsProjectId(null)
          }}
          onSaved={() => refresh()}
        />
      ) : null}

      {nameRequest ? (
        <NameDialog
          key={
            nameRequest.mode === "rename" ||
            nameRequest.mode === "rename-folder"
              ? nameRequest.id
              : nameRequest.mode
          }
          title={
            nameRequest.mode === "create"
              ? "New project"
              : nameRequest.mode === "rename"
                ? "Rename project"
                : nameRequest.mode === "create-folder"
                  ? "New folder"
                  : "Rename folder"
          }
          description={
            nameRequest.mode === "create"
              ? "Projects keep their own program and routine lists. A new project starts with both lists empty."
              : nameRequest.mode === "rename"
                ? "This only changes the project name. Issues stay where they are."
                : nameRequest.mode === "create-folder"
                  ? "Folders group projects in this list. Drag a project onto a folder to put it inside, or drag it back out."
                  : "Projects in this folder stay inside it."
          }
          label={
            nameRequest.mode === "create" || nameRequest.mode === "rename"
              ? "Project name"
              : "Folder name"
          }
          initial={
            nameRequest.mode === "rename" ||
            nameRequest.mode === "rename-folder"
              ? nameRequest.initial
              : ""
          }
          confirmLabel={
            nameRequest.mode === "create" ||
            nameRequest.mode === "create-folder"
              ? "Create"
              : "Save"
          }
          onOpenChange={(open) => {
            if (!open) setNameRequest(null)
          }}
          onSubmit={submitName}
        />
      ) : null}

      {programsOpen && project ? (
        <OptionsDialog
          title={`Programs for ${project.name}`}
          description="These names are available on every issue in this project. Other projects keep their own lists, and a new project starts with none."
          placeholder="Program name"
          options={programs}
          onOpenChange={setProgramsOpen}
          onCreate={async (name) => {
            await unwrap(api.createProgram(project.id, name))
            refresh()
          }}
          onRename={async (id, name) => {
            await unwrap(api.renameProgram(id, name))
            refresh()
          }}
          onDelete={async (id) => {
            await unwrap(api.deleteProgram(id))
            refresh()
          }}
        />
      ) : null}

      {routinesOpen && project ? (
        <OptionsDialog
          title={`Routines for ${project.name}`}
          description="Each routine belongs to one program. An issue lists only the routines for the program you pick. Routines saved before that change stay here until you assign a program."
          placeholder="Routine name"
          options={routines}
          programs={programs}
          onOpenChange={setRoutinesOpen}
          onCreate={async (name, programId) => {
            if (!programId) throw new Error("Choose a program first.")
            await unwrap(api.createRoutine(project.id, programId, name))
            refresh()
          }}
          onAssignProgram={async (id, programId) => {
            await unwrap(api.assignRoutine(id, programId))
            refresh()
          }}
          onRename={async (id, name) => {
            await unwrap(api.renameRoutine(id, name))
            refresh()
          }}
          onDelete={async (id) => {
            await unwrap(api.deleteRoutine(id))
            refresh()
          }}
        />
      ) : null}

      {typesOpen ? (
        <OptionsDialog
          title="Issue types"
          description="Types are shared by every project. Bug, New feature, and Change are always available. Add any others you use."
          placeholder="Type name"
          options={types}
          onOpenChange={setTypesOpen}
          onCreate={async (name) => {
            await unwrap(api.createType(name))
            refresh()
          }}
          onRename={async (id, name) => {
            await unwrap(api.renameType(id, name))
            refresh()
          }}
          onDelete={async (id) => {
            await unwrap(api.deleteType(id))
            refresh()
          }}
        />
      ) : null}

      {assigning ? (
        <AssignDialog
          api={api}
          issue={assigning}
          onOpenChange={(open) => {
            if (!open) setAssigning(null)
          }}
          onAssigned={() => {
            setAssigning(null)
            refresh()
          }}
        />
      ) : null}

      {issueOpen && draft && (project || editing) ? (
        <IssueDialog
          key={formKey}
          projectName={
            projects.find((item) => item.id === (editing?.projectId ?? project?.id))
              ?.name ??
            project?.name ??
            "this project"
          }
          draft={draft}
          editing={editing !== null}
          programs={programs}
          routines={routines}
          types={types}
          api={api}
          currentUser={currentUser}
          onOpenChange={(open) => {
            setIssueOpen(open)
            if (!open) setEditing(null)
          }}
          onManagePrograms={() => setProgramsOpen(true)}
          onManageRoutines={() => setRoutinesOpen(true)}
          onManageTypes={() => setTypesOpen(true)}
          onSubmit={saveIssue}
          onDelete={removeIssue}
        />
      ) : null}

      {appearanceDialog}
      {usersDialog}
      {helpDialog}
      {settingsDialog}

      <AlertDialog
        open={deleteFolder !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteFolder(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteFolder?.name ?? "this folder"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Projects in this folder move back to the main list. Their issues
              stay where they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                void removeFolder().catch((error: unknown) =>
                  setBanner(messageOf(error))
                )
              }
            >
              Delete folder
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteProjectId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteProjectId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {project?.name ?? "this project"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Its issues, programs, and routines are removed. Issue types you
              added stay available on every other project.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                void removeProject().catch((error: unknown) =>
                  setBanner(messageOf(error))
                )
              }
            >
              Delete project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function ClaimsView({
  projects,
  issues,
  loaded,
  filtered,
  sortKey,
  sortAscending,
  query,
  typeFilter,
  types,
  currentUser,
  canEdit,
  pendingClaimId,
  pendingStatusId,
  pendingTimerId,
  nowMs,
  onQuery,
  onTypeFilter,
  onSortKey,
  onToggleSort,
  onOpenProject,
  onEdit,
  onClaim,
  onAssign,
  onToggleStatus,
  onToggleTimer,
}: {
  projects: Project[]
  issues: Issue[]
  loaded: boolean
  filtered: Issue[]
  sortKey: IssueSort
  sortAscending: boolean
  query: string
  typeFilter: string
  types: NamedOption[]
  currentUser: string | null
  canEdit: boolean
  pendingClaimId: string | null
  pendingStatusId: string | null
  pendingTimerId: string | null
  nowMs: number
  onQuery: (value: string) => void
  onTypeFilter: (value: string) => void
  onSortKey: (value: IssueSort) => void
  onToggleSort: () => void
  onOpenProject: (id: string) => void
  onEdit: (issue: Issue) => void
  onClaim: (issue: Issue) => void
  onAssign: (issue: Issue) => void
  onToggleStatus: (issue: Issue) => void
  onToggleTimer: (issue: Issue) => void
}) {
  const openIssues = issues.filter((issue) => issue.status === "open")
  const groups = projects
    .map((project) => ({
      project,
      open: sortIssues(
        filtered.filter((issue) => issue.projectId === project.id),
        sortKey,
        sortAscending
      ),
    }))
    .filter((group) => group.open.length > 0)
  const name = currentUser ? accountName(currentUser) : null
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  function toggleProject(id: string) {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <>
      <header className="border-b px-5 py-4">
        <h1 className="text-xl font-medium tracking-tight">My claims</h1>
        <p className="text-sm text-muted-foreground">
          {name
            ? `${openIssues.length} ${openIssues.length === 1 ? "issue" : "issues"} claimed by ${name}`
            : "Reading the signed-in account…"}
        </p>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        <Input
          value={query}
          placeholder="Search claimed issues"
          aria-label="Search claimed issues"
          className="w-full max-w-xs"
          onChange={(event) => onQuery(event.target.value)}
        />
        <FilterSelect
          label="Type"
          value={typeFilter}
          onChange={onTypeFilter}
          options={types}
        />
        <div className="ml-4 flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Sort by:</span>
          <Select value={sortKey} onValueChange={(value) => onSortKey(value as IssueSort)}>
            <SelectTrigger className="w-36" aria-label="Sort by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="recent">Recent</SelectItem>
              <SelectItem value="type">Type</SelectItem>
              <SelectItem value="program">Program</SelectItem>
              <SelectItem value="routine">Routine</SelectItem>
              <SelectItem value="rung">Rung</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="Reverse sort order"
            onClick={onToggleSort}
          >
            {sortDirectionLabel(sortKey, sortAscending)}
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!loaded ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">Loading issues…</p>
        ) : openIssues.length === 0 ? (
          <div className="mx-auto max-w-lg px-5 py-16">
            <h2 className="text-lg font-medium">No claimed issues</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {name
                ? `${name} has no open claimed issues. Open a project and claim one to see it here.`
                : "IssueHub is still reading the account logged into this computer."}
            </p>
          </div>
        ) : groups.length === 0 ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">
            No claimed issues match these filters.
          </p>
        ) : (
          groups.map((group) => {
            const expanded = !collapsed.has(group.project.id)
            return (
            <section key={group.project.id}>
              <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-muted/80 px-3 py-1 backdrop-blur-sm">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm font-medium"
                  aria-expanded={expanded}
                  onClick={() => toggleProject(group.project.id)}
                >
                  <ChevronRight
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform",
                      expanded && "rotate-90"
                    )}
                  />
                  <h2 className="truncate">{group.project.name}</h2>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {group.open.length}
                  </span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenProject(group.project.id)}
                >
                  Open project
                </Button>
              </div>
              {expanded ? (
                <ul>
                  {group.open.map((issue) => (
                    <IssueRow
                      key={issue.id}
                      issue={issue}
                      currentUser={currentUser}
                      canEdit={canEdit}
                      pendingClaimId={pendingClaimId}
                      pendingStatusId={pendingStatusId}
                      pendingTimerId={pendingTimerId}
                      nowMs={nowMs}
                      onEdit={() => onEdit(issue)}
                      onClaim={() => onClaim(issue)}
                      onAssign={() => onAssign(issue)}
                      onToggleStatus={() => onToggleStatus(issue)}
                      onToggleTimer={() => onToggleTimer(issue)}
                    />
                  ))}
                </ul>
              ) : null}
            </section>
            )
          })
        )}
      </div>
    </>
  )
}

function routineFilterLabel(routine: NamedOption, routines: NamedOption[]) {
  const sameName = routines.filter(
    (item) =>
      item.name.localeCompare(routine.name, undefined, { sensitivity: "accent" }) ===
      0
  )
  if (sameName.length < 2) return routine.name
  return routine.programName
    ? `${routine.programName} · ${routine.name}`
    : `${routine.name} (no program)`
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: NamedOption[]
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-40" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value="all">Any {label.toLowerCase()}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function IssueRow({
  issue,
  currentUser,
  canEdit,
  pendingClaimId,
  pendingStatusId,
  pendingTimerId,
  nowMs,
  onEdit,
  onClaim,
  onAssign,
  onToggleStatus,
  onToggleTimer,
}: {
  issue: Issue
  currentUser: string | null
  canEdit: boolean
  pendingClaimId: string | null
  pendingStatusId: string | null
  pendingTimerId: string | null
  nowMs: number
  onEdit: () => void
  onClaim: () => void
  onAssign: () => void
  onToggleStatus: () => void
  onToggleTimer: () => void
}) {
  const holder = issue.claimedBy ? accountName(issue.claimedBy) : null
  const canRelease = holder !== null && (holder === currentUser || canEdit)
  const runningSeconds =
    issue.timeRunning && issue.timeStartedAt
      ? Math.max(0, Math.floor((nowMs - Date.parse(issue.timeStartedAt)) / 1000))
      : 0
  const shownTotal = issue.timeRunning
    ? Math.max(
        0,
        issue.timeTotalSeconds - issue.timeSessionSeconds + runningSeconds
      )
    : issue.timeTotalSeconds
  return (
    <li className="flex items-start gap-3 border-b bg-background px-5 py-3">
      <div className="flex w-28 shrink-0 flex-col items-start gap-1 pt-0.5">
        <Badge
          variant="outline"
          className={cn("max-w-full", typeBadgeClass(issue.typeId))}
        >
          {issue.typeName ?? "Type"}
        </Badge>
        <Badge
          variant="outline"
          className={cn("max-w-full", priorityBadgeClass(issue.priority))}
        >
          {priorityLabel(issue.priority)}
        </Badge>
      </div>
      <button type="button" className="min-w-0 flex-1 text-left" onClick={onEdit}>
        <div className="flex items-baseline justify-between gap-3">
          <span
            className={cn(
              "truncate font-medium",
              issue.status === "resolved" && "text-muted-foreground"
            )}
          >
            {issue.name}
          </span>
          <span
            className={cn(
              "shrink-0 font-mono text-sm",
              issue.rung ? "text-rung" : "text-muted-foreground"
            )}
          >
            {issue.rung ? `Rung ${issue.rung}` : "—"}
          </span>
        </div>
        <div className="mt-1 truncate font-mono text-xs text-muted-foreground">
          {issue.programName ?? "—"} · {issue.routineName ?? "—"}
        </div>
        {issue.description ? (
          <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">
            {issue.description}
          </p>
        ) : null}
      </button>
      <div className="flex w-64 shrink-0 flex-col items-end gap-1 text-right">
        <span className="text-xs text-muted-foreground">
          {formatDate(issue.updatedAt)}
        </span>
        {issue.dueDate ? (
          <span className="flex flex-wrap items-center justify-end gap-1.5 text-xs">
            <span>Due {formatDueDate(issue.dueDate)}</span>
            <DueAttentionBadge
              attention={dueAttention(issue.dueDate, issue.status)}
            />
          </span>
        ) : null}
        <span className="text-xs leading-snug">
          {issue.claimedBy
            ? `Claimed by ${accountName(issue.claimedBy)}`
            : "Unclaimed"}
        </span>
        <div className="flex flex-wrap justify-end gap-1">
          {issue.claimedBy ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                pendingClaimId === issue.id || currentUser === null || !canRelease
              }
              title={
                holder && currentUser !== null && !canRelease
                  ? `Only ${holder} can release this issue.`
                  : undefined
              }
              onClick={onClaim}
            >
              Release
            </Button>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pendingClaimId === issue.id || currentUser === null}
                onClick={onClaim}
              >
                Claim
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={currentUser === null}
                onClick={onAssign}
              >
                Assign
              </Button>
            </>
          )}
        </div>
        {issue.timeRunning ? (
          <span className="font-mono text-xs leading-snug">
            Current {formatTimer(runningSeconds)}
            <br />
            Total {formatTimer(shownTotal)}
          </span>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pendingTimerId === issue.id || currentUser === null}
          onClick={onToggleTimer}
        >
          {issue.timeRunning ? "Pause issue" : "Start issue"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pendingStatusId === issue.id}
          onClick={onToggleStatus}
        >
          {issue.status === "open" ? "Resolve" : "Reopen"}
        </Button>
        {issue.status === "resolved" && issue.resolvedBy ? (
          <span className="text-xs leading-snug text-muted-foreground">
            Resolved by {accountName(issue.resolvedBy)}
          </span>
        ) : null}
      </div>
    </li>
  )
}

function formatTimer(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
}

function DueAttentionBadge({ attention }: { attention: DueAttention | null }) {
  if (attention === "today") {
    return (
      <Badge className="border-transparent bg-yellow-100 text-yellow-950">
        Due Today
      </Badge>
    )
  }
  if (attention === "overdue") {
    return (
      <Badge className="border-transparent bg-red-100 text-red-950">
        Overdue
      </Badge>
    )
  }
  return null
}

function priorityBadgeClass(priority: string) {
  if (priority === "low") {
    return "border-transparent bg-green-100 text-green-950"
  }
  if (priority === "medium") {
    return "border-transparent bg-yellow-100 text-yellow-950"
  }
  if (priority === "high") {
    return "border-transparent bg-orange-100 text-orange-950"
  }
  return "border-transparent bg-red-100 text-red-950"
}

function accountName(value: string) {
  const slash = Math.max(value.lastIndexOf("\\"), value.lastIndexOf("/"))
  const name = slash >= 0 ? value.slice(slash + 1) : value
  return name.trim()
}

function typeBadgeClass(typeId: string) {
  if (typeId === "type-bug") {
    return "border-transparent bg-red-100 text-red-950"
  }
  if (typeId === "type-feature") {
    return "border-transparent bg-emerald-100 text-emerald-950"
  }
  if (typeId === "type-change") {
    return "border-transparent bg-amber-100 text-amber-950"
  }
  return "border-transparent bg-secondary text-secondary-foreground"
}

function ScreenMessage({
  title,
  user,
  children,
}: {
  title: string
  user?: string | null
  children: ReactNode
}) {
  return (
    <main className="flex min-h-0 flex-1 items-center justify-center bg-background p-8">
      <div className="max-w-md">
        <h1 className="text-xl font-medium">{title}</h1>
        <div className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {children}
        </div>
        {user ? (
          <p className="mt-4 text-sm text-foreground">
            Logged in as {accountName(user)}
          </p>
        ) : null}
      </div>
    </main>
  )
}
