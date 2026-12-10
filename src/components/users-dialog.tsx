import { useEffect, useState } from "react"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { Input } from "@/components/ui/input"
import type { AppUser, IssueHubApi, UserAccess } from "@/lib/types"

export function UsersDialog({
  api,
  access,
  onOpenChange,
  onAccess,
}: {
  api: IssueHubApi
  access: UserAccess
  onOpenChange: (open: boolean) => void
  onAccess: (access: UserAccess) => void
}) {
  const [users, setUsers] = useState<AppUser[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<AppUser | null>(null)

  function remember(next: AppUser[]) {
    setUsers(next)
    setDrafts(Object.fromEntries(next.map((user) => [user.id, user.fullName])))
  }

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
      setDrafts(Object.fromEntries(result.data.map((user) => [user.id, user.fullName])))
    })
    void api.userAccess().then((result) => {
      if (cancelled || !result.ok) return
      onAccess(result.data)
    })
    return () => {
      cancelled = true
    }
  }, [api, onAccess])

  const dirty =
    users?.some((user) => (drafts[user.id] ?? "") !== user.fullName) ?? false

  async function save() {
    if (!users || !access.canEdit || !dirty) return
    const changed = users
      .filter((user) => (drafts[user.id] ?? "") !== user.fullName)
      .map((user) => ({ id: user.id, fullName: drafts[user.id] ?? "" }))
    setSaving(true)
    setError(null)
    const result = await api.saveUsers(changed)
    setSaving(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    remember(result.data)
  }

  async function remove(user: AppUser) {
    if (!access.canEdit) return
    setRemoving(true)
    setError(null)
    const result = await api.deleteUser(user.id)
    setRemoving(false)
    setPendingDelete(null)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setUsers(result.data)
    setDrafts((current) => {
      const next = { ...current }
      delete next[user.id]
      for (const saved of result.data) {
        if (next[saved.id] === undefined) next[saved.id] = saved.fullName
      }
      return next
    })
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>User Management</DialogTitle>
          <DialogDescription>
            People who have opened this database. The username is the account
            recorded when someone claims or resolves an issue.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">
          {access.canEdit
            ? "This account can edit users."
            : "This account cannot edit users."}
        </p>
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
          <>
            <div className="max-h-80 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left">
                  <tr>
                    <th className="px-3 py-2 font-medium" scope="col">
                      Username
                    </th>
                    <th className="px-3 py-2 font-medium" scope="col">
                      Full name
                    </th>
                    {access.canEdit ? (
                      <th className="w-12 px-2 py-2" scope="col">
                        <span className="sr-only">Remove</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id} className="border-t">
                      <td className="px-3 py-2">{user.username}</td>
                      <td className="px-3 py-2">
                        {access.canEdit ? (
                          <Input
                            value={drafts[user.id] ?? ""}
                            aria-label={`Full name for ${user.username}`}
                            disabled={saving || removing}
                            onChange={(event) =>
                              setDrafts((current) => ({
                                ...current,
                                [user.id]: event.target.value,
                              }))
                            }
                          />
                        ) : (
                          user.fullName
                        )}
                      </td>
                      {access.canEdit ? (
                        <td className="px-2 py-2 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="text-muted-foreground hover:text-destructive"
                            aria-label={`Remove ${user.username}`}
                            disabled={saving || removing}
                            onClick={() => setPendingDelete(user)}
                          >
                            <Trash2 />
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {access.canEdit ? (
              <div className="flex justify-end">
                <Button
                  type="button"
                  disabled={!dirty || saving || removing}
                  onClick={() => void save()}
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
              </div>
            ) : null}
          </>
        )}
        <AlertDialog
          open={pendingDelete !== null}
          onOpenChange={(open) => {
            if (!open && !removing) setPendingDelete(null)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Remove {pendingDelete?.username ?? "this user"}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                This takes the account off the user list. Issues they claimed or
                resolved stay on their projects.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={removing || pendingDelete === null}
                onClick={(event) => {
                  event.preventDefault()
                  if (pendingDelete) void remove(pendingDelete)
                }}
              >
                {removing ? "Removing…" : "Remove"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}
