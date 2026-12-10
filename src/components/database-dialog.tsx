import { useState } from "react"
import { Copy, FolderOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { messageOf } from "@/lib/format"
import type { DatabaseSettings, IssueHubApi } from "@/lib/types"

export function DatabaseDialog({
  api,
  open,
  settings,
  onOpenChange,
  onApply,
}: {
  api: IssueHubApi
  open: boolean
  settings: DatabaseSettings
  onOpenChange: (open: boolean) => void
  onApply: (settings: DatabaseSettings) => void
}) {
  const [databasePath, setDatabasePath] = useState(settings.databasePath)
  const [updatesFolder, setUpdatesFolder] = useState(settings.updatesFolder)
  const [message, setMessage] = useState<string | null>(settings.error)
  const [busy, setBusy] = useState(false)

  async function chooseFile() {
    setMessage(null)
    const result = await api.chooseDatabaseFile()
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    if (result.data) setDatabasePath(result.data)
  }

  async function chooseUpdatesFolder() {
    setMessage(null)
    const result = await api.chooseUpdatesFolder()
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    if (result.data) setUpdatesFolder(result.data)
  }

  async function save() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await api.saveDatabase(databasePath, updatesFolder)
      if (!result.ok) {
        setMessage(result.error)
        return
      }
      onApply(result.data)
    } catch (error) {
      setMessage(messageOf(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Database location</DialogTitle>
          <DialogDescription>
            Put the database file in a shared folder on the company server.
            Enter that path on every computer. IssueHub opens the file directly,
            so it stays available when nobody else has the app open.
          </DialogDescription>
        </DialogHeader>

        {message ? (
          <p className="text-sm text-destructive" role="alert">
            {message}
          </p>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="database-path">Database file</Label>
          <div className="flex gap-2">
            <Input
              id="database-path"
              value={databasePath}
              placeholder={"\\\\fileserver\\plc\\issuehub.sqlite"}
              disabled={busy}
              onChange={(event) => setDatabasePath(event.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void chooseFile()}
            >
              <FolderOpen />
              Browse
            </Button>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          On Windows, use a path like \\fileserver\plc\issuehub.sqlite. On a
          Mac, use the mounted folder, such as /Volumes/plc/issuehub.sqlite. The
          shared folder has to let each person create files next to the
          database.
        </p>
        <div className="space-y-2">
          <Label htmlFor="updates-folder">Updates folder</Label>
          <div className="flex gap-2">
            <Input
              id="updates-folder"
              value={updatesFolder}
              placeholder="Same folder as the database"
              disabled={busy}
              onChange={(event) => setUpdatesFolder(event.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void chooseUpdatesFolder()}
            >
              <FolderOpen />
              Browse
            </Button>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Leave this blank to look next to the database. IssueHub checks that
          folder for a newer IssueHub Setup program when it opens, and again
          every hour. Put the setup file there, named like IssueHub Setup
          1.2.0.exe.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={() => void save()}>
            Save and open
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!databasePath.trim()}
            onClick={() => void api.copyText(databasePath.trim())}
          >
            <Copy />
            Copy path
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void api.showDatabaseFile().then((result) => {
                if (!result.ok) setMessage(result.error)
              })
            }
          >
            Show file
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
