import { useEffect, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
  const [error, setError] = useState<string | null>(null)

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
    })
    void api.userAccess().then((result) => {
      if (cancelled || !result.ok) return
      onAccess(result.data)
    })
    return () => {
      cancelled = true
    }
  }, [api, onAccess])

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
        {access.editorsFile ? (
          <div className="space-y-1 text-sm">
            <p>
              {access.canEdit
                ? "This account can edit users."
                : "This account cannot edit users."}
            </p>
            <p className="text-xs break-all text-muted-foreground">
              Allowed accounts are read from {access.editorsFile}
            </p>
          </div>
        ) : null}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : users === null ? (
          <p className="text-sm text-muted-foreground">Loading users…</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No users have opened this database yet.
          </p>
        ) : (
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
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-t">
                    <td className="px-3 py-2">{user.username}</td>
                    <td className="px-3 py-2">{user.fullName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
