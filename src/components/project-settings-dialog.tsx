import { useState } from "react"
import { FolderOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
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
import type { IssueHubApi, LogixImportResult, Project } from "@/lib/types"

export function ProjectSettingsDialog({
  api,
  project,
  onOpenChange,
  onSaved,
}: {
  api: IssueHubApi
  project: Project
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const [acdPath, setAcdPath] = useState(project.acdPath)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function browse() {
    setError(null)
    const result = await api.chooseAcdFile(acdPath)
    if (!result.ok) {
      setError(result.error)
      return
    }
    if (result.data) setAcdPath(result.data)
  }

  async function save() {
    setBusy(true)
    setError(null)
    setMessage(null)
    const result = await api.setProjectAcd(project.id, acdPath)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setAcdPath(result.data.acdPath)
    setMessage(result.data.acdPath ? "Saved the Logix project path." : "Cleared the Logix project path.")
    onSaved()
  }

  async function importProject() {
    setBusy(true)
    setError(null)
    setMessage(null)
    const result = await api.importLogixProject(project.id, acdPath)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      onSaved()
      return
    }
    setAcdPath(result.data.project.acdPath)
    setMessage(importSummary(result.data))
    onSaved()
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && busy) return
        onOpenChange(open)
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Project settings</DialogTitle>
          <DialogDescription>
            Settings for {project.name}. Import reads program and routine names
            from a Studio 5000 project on this computer.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
        <div className="space-y-2">
          <Label htmlFor="acd-path">Logix project file</Label>
          <div className="flex gap-2">
            <Input
              id="acd-path"
              value={acdPath}
              placeholder="C:\plc\Line3.ACD"
              disabled={busy}
              onChange={(event) => setAcdPath(event.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void browse()}
            >
              <FolderOpen />
              Browse
            </Button>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Choose the .ACD file for this project. Import adds its program and
          routine names to the lists everyone already shares. The computer that
          runs the import needs Windows, Studio 5000 version 31 or later, and
          the Logix Designer SDK.
        </p>
        {busy ? (
          <p className="text-sm text-muted-foreground">
            Reading the Logix project. This can take a few minutes.
          </p>
        ) : null}
        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
          <Button type="button" disabled={busy} onClick={() => void importProject()}>
            Import from Logix project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function importSummary(result: LogixImportResult) {
  if (result.programsFound + result.routinesFound === 0) {
    return "That Logix project did not contain any programs or routines."
  }
  if (result.programsAdded + result.routinesAdded === 0) {
    return "Those programs and routines are already on this project."
  }
  return `Added ${countPhrase(result.programsAdded, "program", "programs")} and ${countPhrase(result.routinesAdded, "routine", "routines")}.`
}

function countPhrase(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`
}
