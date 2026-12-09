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
import type { DatabaseSettings, RungbookApi } from "@/lib/types"

export function DatabaseDialog({
  api,
  open,
  settings,
  onOpenChange,
  onApply,
}: {
  api: RungbookApi
  open: boolean
  settings: DatabaseSettings
  onOpenChange: (open: boolean) => void
  onApply: (settings: DatabaseSettings, close?: boolean) => void
}) {
  const [serverUrl, setServerUrl] = useState(settings.serverUrl)
  const [token, setToken] = useState(settings.token)
  const [dataFile, setDataFile] = useState(settings.dataFile)
  const [port, setPort] = useState(String(settings.port))
  const [hostToken, setHostToken] = useState(settings.hostToken)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const hosting = settings.hosting && settings.serverRunning

  async function connect() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await api.saveConnection(serverUrl, token)
      if (!result.ok) {
        setMessage(result.error)
        return
      }
      onApply(result.data, true)
    } catch (error) {
      setMessage(messageOf(error))
    } finally {
      setBusy(false)
    }
  }

  async function chooseFile() {
    setMessage(null)
    const result = await api.chooseDatabaseFile()
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    if (result.data) setDataFile(result.data)
  }

  async function startHost() {
    setBusy(true)
    setMessage(null)
    try {
      const parsed = Number(port)
      const result = await api.startHosting(dataFile, parsed, hostToken)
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

  async function stopHost() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await api.stopHosting()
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
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Database</DialogTitle>
          <DialogDescription>
            One computer holds the database. Every other computer installs
            Rungbook and enters that computer's address. They all edit the same
            issues.
          </DialogDescription>
        </DialogHeader>

        {message ? (
          <p className="text-sm text-destructive" role="alert">
            {message}
          </p>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-sm font-medium">Connect to a database server</h2>
          <div className="space-y-2">
            <Label htmlFor="server-url">Server address</Label>
            <Input
              id="server-url"
              value={serverUrl}
              placeholder="http://plc-server:47421"
              disabled={hosting || busy}
              onChange={(event) => setServerUrl(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="server-key">Access key</Label>
            <Input
              id="server-key"
              type="password"
              value={token}
              autoComplete="off"
              placeholder="Leave blank if the server does not use one"
              disabled={hosting || busy}
              onChange={(event) => setToken(event.target.value)}
            />
          </div>
          <Button
            type="button"
            disabled={hosting || busy}
            onClick={() => void connect()}
          >
            Save and connect
          </Button>
          {hosting ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              This computer is hosting. Stop hosting before connecting to a
              different database.
            </p>
          ) : null}
        </section>

        <section className="space-y-3 border-t pt-4">
          <h2 className="text-sm font-medium">
            Host the database on this computer
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            The file stays on this computer. Other people do not open the file.
            They connect to the address shown after hosting starts. Hosting
            keeps running after you close the window.
          </p>
          <div className="space-y-2">
            <Label htmlFor="data-file">Database file</Label>
            <div className="flex gap-2">
              <Input
                id="data-file"
                value={dataFile}
                disabled={hosting || busy}
                onChange={(event) => setDataFile(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={hosting || busy}
                onClick={() => void chooseFile()}
              >
                <FolderOpen />
                Browse
              </Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="host-port">Port</Label>
              <Input
                id="host-port"
                inputMode="numeric"
                value={port}
                disabled={hosting || busy}
                onChange={(event) => setPort(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="host-key">Access key</Label>
              <Input
                id="host-key"
                type="password"
                value={hostToken}
                autoComplete="off"
                placeholder="Optional"
                disabled={hosting || busy}
                onChange={(event) => setHostToken(event.target.value)}
              />
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Leave the access key blank so any installed copy on this network can
            edit. Set a key if each computer should have to enter the same one.
          </p>
          <div className="flex flex-wrap gap-2">
            {hosting ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void stopHost()}
              >
                Stop hosting
              </Button>
            ) : (
              <Button
                type="button"
                disabled={busy}
                onClick={() => void startHost()}
              >
                Start hosting
              </Button>
            )}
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
          {hosting && settings.shareUrls.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">
                Other computers use this address
              </p>
              <ul className="space-y-1">
                {settings.shareUrls.map((url) => (
                  <li key={url} className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate text-xs">
                      {url}
                    </code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void api.copyText(url)}
                    >
                      <Copy />
                      Copy
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </DialogContent>
    </Dialog>
  )
}
