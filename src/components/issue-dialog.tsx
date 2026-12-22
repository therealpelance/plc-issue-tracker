import { useEffect, useState } from "react"
import type { FormEvent } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { DueDateField } from "@/components/due-date-field"
import {
  PRIORITIES,
  formatDueDate,
  parseDueDate,
  type Priority,
} from "@/lib/dates"
import { messageOf } from "@/lib/format"
import type {
  AppUser,
  Issue,
  IssueHubApi,
  IssueInput,
  IssueStatus,
  NamedOption,
} from "@/lib/types"

export type IssueDraft = {
  name: string
  description: string
  programId: string
  routineId: string
  rung: string
  typeId: string
  status: IssueStatus
  priority: Priority
  dueDate: string
}

export function draftFromIssue(issue: Issue): IssueDraft {
  return {
    name: issue.name,
    description: issue.description,
    programId: issue.programId ?? "none",
    routineId: issue.routineId ?? "none",
    rung: issue.rung,
    typeId: issue.typeId,
    status: issue.status,
    priority: issue.priority,
    dueDate: formatDueDate(issue.dueDate),
  }
}

export function emptyDraft(types: NamedOption[]): IssueDraft {
  return {
    name: "",
    description: "",
    programId: "none",
    routineId: "none",
    rung: "",
    typeId:
      types.find((type) => type.id === "type-bug")?.id ?? types[0]?.id ?? "",
    status: "open",
    priority: "medium",
    dueDate: "",
  }
}

export function IssueDialog({
  projectName,
  draft,
  editing,
  programs,
  routines,
  types,
  api,
  currentUser,
  onOpenChange,
  onManagePrograms,
  onManageRoutines,
  onManageTypes,
  onSubmit,
  onDelete,
}: {
  projectName: string
  draft: IssueDraft
  editing: boolean
  programs: NamedOption[]
  routines: NamedOption[]
  types: NamedOption[]
  api: IssueHubApi | undefined
  currentUser: string | null
  onOpenChange: (open: boolean) => void
  onManagePrograms: () => void
  onManageRoutines: () => void
  onManageTypes: () => void
  onSubmit: (input: Omit<IssueInput, "projectId">) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const [name, setName] = useState(draft.name)
  const [description, setDescription] = useState(draft.description)
  const [programId, setProgramId] = useState(draft.programId)
  const [routineId, setRoutineId] = useState(draft.routineId)
  const [rung, setRung] = useState(draft.rung)
  const [typeId, setTypeId] = useState(draft.typeId)
  const [status, setStatus] = useState<IssueStatus>(draft.status)
  const [priority, setPriority] = useState<Priority>(draft.priority)
  const [dueDate, setDueDate] = useState(draft.dueDate)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [assigneeId, setAssigneeId] = useState<string | null>(null)
  const [assigning, setAssigning] = useState(false)
  const [users, setUsers] = useState<AppUser[] | null>(null)
  const [usersError, setUsersError] = useState<string | null>(null)

  const programValue = programs.some((item) => item.id === programId)
    ? programId
    : "none"
  const routineChoices =
    programValue === "none"
      ? []
      : routines.filter((item) => item.programId === programValue)
  const storedRoutine = routines.find((item) => item.id === routineId)
  const routineInProgram = routineChoices.some((item) => item.id === routineId)
  const storedRoutineOutsideProgram = Boolean(
    storedRoutine && !routineInProgram
  )
  const routineOptions =
    storedRoutine && !routineInProgram
      ? [
          ...routineChoices,
          {
            ...storedRoutine,
            name: `${storedRoutine.name} (not in this program)`,
          },
        ]
      : routineChoices
  const routineSelectValue = storedRoutine ? storedRoutine.id : "none"
  const typeValue = types.some((item) => item.id === typeId)
    ? typeId
    : (types[0]?.id ?? "")
  const selfName = currentUser ? accountName(currentUser) : null
  const selfUser = users?.find((user) => user.username === selfName) ?? null
  const assignee = users?.find((user) => user.id === assigneeId) ?? null

  useEffect(() => {
    if (editing || !api) return
    let cancelled = false
    void api.listUsers().then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setUsersError(result.error)
        setUsers([])
        return
      }
      setUsers(result.data)
    })
    return () => {
      cancelled = true
    }
  }, [api, editing])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError("Issue name is required.")
      return
    }
    if (!typeValue) {
      setError("Choose a type.")
      return
    }
    if (storedRoutineOutsideProgram) {
      setError(
        programValue === "none"
          ? "Choose a program before saving a routine, or set the routine to None."
          : "That routine is not in the selected program. Choose a routine from the list, or set it to None."
      )
      return
    }
    let due: string | null
    try {
      due = parseDueDate(dueDate)
    } catch (caught) {
      setError(messageOf(caught))
      return
    }
    setPending(true)
    setError(null)
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        programId: programValue === "none" ? null : programValue,
        routineId: routineSelectValue === "none" ? null : routineSelectValue,
        rung: rung.trim(),
        typeId: typeValue,
        status,
        priority,
        dueDate: due,
        assigneeId: editing ? undefined : assigneeId,
      })
      onOpenChange(false)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setPending(false)
    }
  }

  async function remove() {
    setPending(true)
    setError(null)
    try {
      await onDelete()
      setConfirming(false)
      onOpenChange(false)
    } catch (caught) {
      setConfirming(false)
      setError(messageOf(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(40rem,calc(100%-2rem))] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit issue" : "New issue"}</DialogTitle>
            <DialogDescription>
              Logged on {projectName}. The routine list follows the program
              you pick. Types are shared by every project.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="issue-name">Issue name</Label>
              <Input
                id="issue-name"
                value={name}
                autoFocus
                maxLength={140}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="issue-description">Description</Label>
              <Textarea
                id="issue-description"
                value={description}
                rows={4}
                maxLength={10000}
                placeholder="What the logic does, and what it should do."
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <ChoiceField
              id="issue-program"
              label="Program"
              value={programValue}
              emptyLabel="None"
              options={programs}
              onChange={(value) => {
                setProgramId(value)
                setRoutineId((current) => {
                  if (current === "none") return current
                  const kept = routines.some(
                    (item) => item.id === current && item.programId === value
                  )
                  return kept ? current : "none"
                })
              }}
              hint={
                programs.length === 0
                  ? "No programs on this project yet."
                  : undefined
              }
              actionLabel="Add programs"
              onAction={onManagePrograms}
            />
            <ChoiceField
              id="issue-routine"
              label="Routine"
              value={routineSelectValue}
              emptyLabel="None"
              options={routineOptions}
              onChange={setRoutineId}
              hint={
                storedRoutineOutsideProgram
                  ? "The routine on this issue is not in this program. Choose one from the list, or set it to None."
                  : programValue === "none"
                    ? "Choose a program to see its routines."
                    : routineChoices.length === 0
                      ? "No routines in this program yet."
                      : undefined
              }
              actionLabel="Add routines"
              onAction={onManageRoutines}
            />
            <div className="grid gap-2">
              <Label htmlFor="issue-rung">Rung</Label>
              <Input
                id="issue-rung"
                value={rung}
                inputMode="numeric"
                maxLength={32}
                placeholder="14"
                className="font-mono"
                onChange={(event) => setRung(event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="issue-type">Type</Label>
              <Select value={typeValue} onValueChange={setTypeId}>
                <SelectTrigger id="issue-type" className="w-full">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent position="popper">
                  {types.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <button
                type="button"
                className="w-fit text-xs font-medium text-foreground underline-offset-2 hover:underline"
                onClick={onManageTypes}
              >
                Add a type
              </button>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="issue-priority">Priority</Label>
              <Select
                value={priority}
                onValueChange={(value) => setPriority(value as Priority)}
              >
                <SelectTrigger id="issue-priority" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {PRIORITIES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DueDateField value={dueDate} onChange={setDueDate} />
            {editing ? null : (
              <div className="grid gap-2 sm:col-span-2">
                <Label>Claimed by</Label>
                {assignee ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm">
                      {assignee.username === selfName
                        ? `Claimed by you (${assignee.username})`
                        : `Assigned to ${assignee.username}`}
                      {assignee.fullName ? ` · ${assignee.fullName}` : ""}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setAssigneeId(null)
                        setAssigning(false)
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!selfUser}
                      onClick={() => {
                        if (!selfUser) return
                        setAssigneeId(selfUser.id)
                        setAssigning(false)
                      }}
                    >
                      Claim
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={users === null || users.length === 0}
                      onClick={() => setAssigning((open) => !open)}
                    >
                      Assign
                    </Button>
                  </div>
                )}
                {assigning && !assignee ? (
                  <UserPicker
                    users={users}
                    error={usersError}
                    onPick={(id) => {
                      setAssigneeId(id)
                      setAssigning(false)
                    }}
                  />
                ) : null}
                {usersError && !assigning ? (
                  <p className="text-xs text-destructive" role="alert">
                    {usersError}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Leave this unclaimed, claim it for yourself, or assign it to
                  someone else. The choice is saved with the issue.
                </p>
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="issue-status">Status</Label>
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as IssueStatus)}
              >
                <SelectTrigger id="issue-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter className="sm:justify-between">
            {editing ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => setConfirming(true)}
              >
                Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                Save issue
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this issue?</AlertDialogTitle>
            <AlertDialogDescription>
              {name.trim() || "This issue"} will be removed from {projectName}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={() => void remove()}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  )
}

function UserPicker({
  users,
  error,
  onPick,
}: {
  users: AppUser[] | null
  error: string | null
  onPick: (id: string) => void
}) {
  if (error) {
    return (
      <p className="text-sm text-destructive" role="alert">
        {error}
      </p>
    )
  }
  if (users === null) {
    return <p className="text-sm text-muted-foreground">Loading users…</p>
  }
  if (users.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No users have opened this database yet.
      </p>
    )
  }
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="grid grid-cols-2 gap-3 border-b bg-muted/50 px-3 py-2 text-sm font-medium">
        <span>Username</span>
        <span>Full name</span>
      </div>
      <div className="max-h-40 overflow-y-auto">
        {users.map((user) => (
          <button
            key={user.id}
            type="button"
            className={cn(
              "grid w-full grid-cols-2 gap-3 border-t px-3 py-2 text-left text-sm first:border-t-0 hover:bg-muted/70"
            )}
            onClick={() => onPick(user.id)}
          >
            <span className="truncate">{user.username}</span>
            <span className="truncate text-muted-foreground">
              {user.fullName || "—"}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function accountName(value: string) {
  const slash = Math.max(value.lastIndexOf("\\"), value.lastIndexOf("/"))
  const name = slash >= 0 ? value.slice(slash + 1) : value
  return name.trim()
}

function ChoiceField({
  id,
  label,
  value,
  emptyLabel,
  options,
  hint,
  actionLabel,
  onChange,
  onAction,
}: {
  id: string
  label: string
  value: string
  emptyLabel: string
  options: NamedOption[]
  hint?: string
  actionLabel: string
  onChange: (value: string) => void
  onAction: () => void
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          <SelectItem value="none">{emptyLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint ? (
        <p className="text-xs text-muted-foreground">
          {hint}{" "}
          <button
            type="button"
            className="font-medium text-foreground underline-offset-2 hover:underline"
            onClick={onAction}
          >
            {actionLabel}
          </button>
        </p>
      ) : (
        <button
          type="button"
          className="w-fit text-xs font-medium text-foreground underline-offset-2 hover:underline"
          onClick={onAction}
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
