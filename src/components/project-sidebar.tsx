import { useState } from "react"
import type { DragEvent } from "react"
import {
  Archive,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Pencil,
  Plus,
  Settings,
  Trash2,
  UserCheck,
} from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import type { Folder as ProjectFolder, Project } from "@/lib/types"

const PROJECT_DRAG = "application/x-issuehub-project"

export function ProjectSidebar({
  projects,
  folders,
  projectId,
  claimsActive,
  onSelectProject,
  onShowClaims,
  onCreateProject,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveProject,
  onOpenSettings,
}: {
  projects: Project[]
  folders: ProjectFolder[]
  projectId: string | null
  claimsActive: boolean
  onSelectProject: (id: string) => void
  onShowClaims: () => void
  onCreateProject: () => void
  onCreateFolder: () => void
  onRenameFolder: (folder: ProjectFolder) => void
  onDeleteFolder: (folder: ProjectFolder) => void
  onMoveProject: (projectId: string, folderId: string | null) => void
  onOpenSettings: (project: Project) => void
}) {
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const loose = projects.filter((project) => project.folderId === null)

  function changeCollapsed(change: (next: Set<string>) => void) {
    setCollapsed((current) => {
      const next = current
        ? new Set(current)
        : new Set(folders.filter((folder) => folder.system).map((folder) => folder.id))
      change(next)
      return next
    })
  }

  function folderOpen(folder: ProjectFolder) {
    if (!collapsed) return !folder.system
    return !collapsed.has(folder.id)
  }

  function markDrop(target: string) {
    setDropTarget((current) => (current === target ? current : target))
  }

  function move(id: string, folderId: string | null) {
    setDraggingId(null)
    setDropTarget(null)
    if (folderId) {
      changeCollapsed((next) => {
        next.delete(folderId)
      })
    }
    const project = projects.find((item) => item.id === id)
    if (!project || project.folderId === folderId) return
    onMoveProject(id, folderId)
  }

  return (
    <>
      <div className="space-y-2 px-3">
        <Button
          className="w-full bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90"
          onClick={onCreateProject}
        >
          <Plus />
          New project
        </Button>
        <Button
          variant="ghost"
          className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          onClick={onCreateFolder}
        >
          <FolderPlus />
          New folder
        </Button>
      </div>
      <div className="mt-4 px-3">
        <Button
          variant="ghost"
          aria-pressed={claimsActive}
          className={cn(
            "w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            claimsActive &&
              "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent"
          )}
          onClick={onShowClaims}
        >
          <UserCheck />
          My claims
        </Button>
      </div>
      <div className="mt-3 px-4 text-xs font-medium tracking-wide text-sidebar-foreground/60 uppercase">
        Projects
      </div>
      <div className="mt-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pb-3">
        {projects.length === 0 && folders.length === 0 ? (
          <p className="px-2 py-3 text-sm text-sidebar-foreground/70">
            No projects yet.
          </p>
        ) : (
          <div className="space-y-1">
            {draggingId ? (
              <div
                className={cn(
                  "rounded-lg border border-dashed px-2.5 py-2 text-xs text-sidebar-foreground/80",
                  dropTarget === "root"
                    ? "border-sidebar-primary bg-sidebar-accent text-sidebar-accent-foreground"
                    : "border-sidebar-border"
                )}
                onDragOver={(event) => {
                  event.preventDefault()
                  event.dataTransfer.dropEffect = "move"
                  markDrop("root")
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  const id = readDrag(event)
                  if (id) move(id, null)
                }}
              >
                Drop here to move a project out of a folder
              </div>
            ) : null}
            {loose.length > 0 ? (
              <ul
                className="space-y-0.5"
                onDragOver={(event) => {
                  if (!draggingId) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = "move"
                  markDrop("root")
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  const id = readDrag(event)
                  if (id) move(id, null)
                }}
              >
                {loose.map((item) => (
                  <ProjectRow
                    key={item.id}
                    project={item}
                    selected={item.id === projectId}
                    dragging={item.id === draggingId}
                    onSelect={() => onSelectProject(item.id)}
                    onDragStart={() => setDraggingId(item.id)}
                    onDragEnd={() => {
                      setDraggingId(null)
                      setDropTarget(null)
                    }}
                    onOpenSettings={() => onOpenSettings(item)}
                  />
                ))}
              </ul>
            ) : null}
            {folders.map((folder) => {
              const children = projects.filter(
                (project) => project.folderId === folder.id
              )
              const openIssueCount = children.reduce(
                (sum, project) => sum + project.openIssueCount,
                0
              )
              const open = folderOpen(folder)
              const hot = dropTarget === folder.id
              return (
                <div
                  key={folder.id}
                  className={cn(
                    "rounded-lg",
                    folder.system && "mt-3",
                    hot && "bg-sidebar-accent ring-1 ring-sidebar-primary"
                  )}
                  onDragOver={(event) => {
                    if (!draggingId) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = "move"
                    markDrop(folder.id)
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    const id = readDrag(event)
                    if (id) move(id, folder.id)
                  }}
                >
                  <div
                    className={cn(
                      "flex items-center gap-0.5",
                      !folder.system && "pr-1"
                    )}
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-sidebar-accent/70"
                      aria-expanded={open}
                      onClick={() =>
                        changeCollapsed((next) => {
                          if (next.has(folder.id)) next.delete(folder.id)
                          else next.add(folder.id)
                        })
                      }
                    >
                      <ChevronRight
                        className={cn(
                          "size-3.5 shrink-0 text-sidebar-foreground/70 transition-transform",
                          open && "rotate-90"
                        )}
                      />
                      {folder.system ? (
                        <Archive className="size-3.5 shrink-0" />
                      ) : open ? (
                        <FolderOpen className="size-3.5 shrink-0" />
                      ) : (
                        <Folder className="size-3.5 shrink-0" />
                      )}
                      <span className="truncate text-sm font-medium">
                        {folder.name}
                      </span>
                      <span
                        className="ml-auto font-mono text-xs text-sidebar-foreground/70 tabular-nums"
                        title={folderCountTitle(openIssueCount)}
                      >
                        {openIssueCount}
                      </span>
                    </button>
                    {folder.system ? null : (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                          aria-label={`Rename ${folder.name}`}
                          onClick={() => onRenameFolder(folder)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-destructive"
                          aria-label={`Delete ${folder.name}`}
                          onClick={() => onDeleteFolder(folder)}
                        >
                          <Trash2 />
                        </Button>
                      </>
                    )}
                  </div>
                  {open ? (
                    children.length === 0 ? (
                      <p className="px-7 py-1.5 text-xs text-sidebar-foreground/60">
                        Drop a project here
                      </p>
                    ) : (
                      <ul className="space-y-0.5 pb-1">
                        {children.map((item) => (
                          <ProjectRow
                            key={item.id}
                            project={item}
                            selected={item.id === projectId}
                            dragging={item.id === draggingId}
                            nested
                            onSelect={() => onSelectProject(item.id)}
                            onDragStart={() => setDraggingId(item.id)}
                            onDragEnd={() => {
                              setDraggingId(null)
                              setDropTarget(null)
                            }}
                            onOpenSettings={() => onOpenSettings(item)}
                          />
                        ))}
                      </ul>
                    )
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}

function ProjectRow({
  project,
  selected,
  dragging,
  nested,
  onSelect,
  onDragStart,
  onDragEnd,
  onOpenSettings,
}: {
  project: Project
  selected: boolean
  dragging: boolean
  nested?: boolean
  onSelect: () => void
  onDragStart: () => void
  onDragEnd: () => void
  onOpenSettings: () => void
}) {
  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        draggable
        title="Drag into a folder, or out of one"
        className={cn(
          "flex w-full cursor-grab items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left active:cursor-grabbing",
          nested && "pl-7",
          selected
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "hover:bg-sidebar-accent/70",
          dragging && "opacity-50"
        )}
        onClick={onSelect}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            onSelect()
          }
        }}
        onDragStart={(event) => {
          event.dataTransfer.setData(PROJECT_DRAG, project.id)
          event.dataTransfer.setData("text/plain", project.id)
          event.dataTransfer.effectAllowed = "move"
          onDragStart()
        }}
        onDragEnd={onDragEnd}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <GripVertical className="size-3.5 shrink-0 text-sidebar-foreground/50" />
          <span className="truncate text-sm font-medium">{project.name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            draggable={false}
            className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            aria-label={`Project settings for ${project.name}`}
            title={`Project settings for ${project.name}`}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              onOpenSettings()
            }}
            onDragStart={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
          >
            <Settings />
          </Button>
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 font-mono text-xs tabular-nums",
              projectCountClass(project)
            )}
            title={projectCountTitle(project)}
          >
            {project.openIssueCount}
          </span>
        </span>
      </div>
    </li>
  )
}

function folderCountTitle(openIssueCount: number) {
  return openIssueCount === 1
    ? "1 unresolved issue"
    : `${openIssueCount} unresolved issues`
}

function projectCountClass(project: Project) {
  if (project.overdueCount > 0) return "bg-red-100 text-red-950"
  if (project.dueTodayCount > 0) return "bg-yellow-100 text-yellow-950"
  return "text-sidebar-foreground/70"
}

function projectCountTitle(project: Project) {
  const unresolved =
    project.openIssueCount === 1
      ? "1 unresolved issue"
      : `${project.openIssueCount} unresolved issues`
  const notes = [unresolved]
  if (project.overdueCount > 0) {
    notes.push(
      project.overdueCount === 1
        ? "1 overdue"
        : `${project.overdueCount} overdue`
    )
  }
  if (project.dueTodayCount > 0) {
    notes.push(
      project.dueTodayCount === 1
        ? "1 due today"
        : `${project.dueTodayCount} due today`
    )
  }
  return notes.join(", ")
}

function readDrag(event: DragEvent) {
  return (
    event.dataTransfer.getData(PROJECT_DRAG) ||
    event.dataTransfer.getData("text/plain")
  )
}
