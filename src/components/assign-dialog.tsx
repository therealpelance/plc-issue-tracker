import { useEffect, useState } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { AppUser, Issue, IssueHubApi } from "@/lib/types"

export function AssignDialog({
  api,
  issue,
  onOpenChange,
  onAssigned,
}: {
  api: IssueHubApi
  issue: Issue
  onOpenChange: (open: boolean) => void
  onAssigned: () => void
}) {
  const [users, setUsers] = useState<AppUser[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    void api.listUsers().then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setError(result.error)
        setUsers([])
        return
      }
      setUsers(result.data)
      const current = issue.claimedBy ? accountName(issue.claimedBy) : null
      const match = current
        ? result.data.find((user) => user.username === current)
        : undefined
      setSelectedId(match?.id ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [api, issue.claimedBy])

  const currentName = issue.claimedBy ? accountName(issue.claimedBy) : null
  const selected = users?.find((user) => user.id === selectedId) ?? null
  const unchanged = selected !== null && selected.username === currentName

  async function assign() {
    if (!selected || unchanged || saving) return
    setSaving(true)
    setError(null)
    const result = await api.assignIssue(issue.id, selected.id)
    setSaving(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onAssigned()
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign issue</DialogTitle>
          <DialogDescription>
            Choose a registered user for {issue.name}.
            {currentName ? ` Currently claimed by ${currentName}.` : " It is unclaimed."}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {users === null ? (
          <p className="text-sm text-muted-foreground">Loading users…</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No users have opened this database yet.
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <div className="grid grid-cols-2 gap-3 border-b bg-muted/50 px-3 py-2 text-sm font-medium">
              <span>Username</span>
              <span>Full name</span>
            </div>
            <div
              role="radiogroup"
              aria-label="Registered users"
              className="max-h-64 overflow-y-auto"
            >
              {users.map((user) => {
                const selectedRow = user.id === selectedId
                return (
                  <button
                    key={user.id}
                    type="button"
                    role="radio"
                    aria-checked={selectedRow}
                    className={cn(
                      "grid w-full grid-cols-2 gap-3 border-t px-3 py-2 text-left text-sm first:border-t-0 hover:bg-muted/70",
                      selectedRow && "bg-accent text-accent-foreground"
                    )}
                    onClick={() => setSelectedId(user.id)}
                  >
                    <span className="truncate">
                      {user.username}
                      {user.username === currentName ? (
                        <span className="ml-2 text-xs opacity-70">Current</span>
                      ) : null}
                    </span>
                    <span className="truncate text-muted-foreground">
                      {user.fullName || "—"}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            type="button"
            disabled={!selected || unchanged || saving}
            onClick={() => void assign()}
          >
            Assign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function accountName(value: string) {
  const slash = Math.max(value.lastIndexOf("\\"), value.lastIndexOf("/"))
  const name = slash >= 0 ? value.slice(slash + 1) : value
  return name.trim()
}
