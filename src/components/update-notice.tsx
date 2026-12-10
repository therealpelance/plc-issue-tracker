import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { InstalledUpdate, UpdateOffer } from "@/lib/types"

export function UpdateNotice({
  offer,
  promptOpen,
  postponedVersion,
  message,
  busy,
  installed,
  onPostpone,
  onInstall,
  onAcknowledge,
}: {
  offer: UpdateOffer | null
  promptOpen: boolean
  postponedVersion: string | null
  message: string | null
  busy: boolean
  installed: InstalledUpdate | null
  onPostpone: () => void
  onInstall: () => void
  onAcknowledge: () => void
}) {
  const showButton =
    offer !== null && postponedVersion === offer.version && !promptOpen

  return (
    <>
      {showButton ? (
        <div className="flex shrink-0 justify-center border-b bg-background px-4 py-2">
          <Button type="button" disabled={busy} onClick={onInstall}>
            Update to {offer.version}
          </Button>
        </div>
      ) : null}
      <Dialog open={installed !== null}>
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-md"
          onPointerDownOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            event.preventDefault()
            onAcknowledge()
          }}
        >
          <DialogHeader>
            <DialogTitle>IssueHub was updated</DialogTitle>
            <DialogDescription>
              Version {installed?.version} is now installed. It replaced version{" "}
              {installed?.previousVersion}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={onAcknowledge}>
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={promptOpen && installed === null}>
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-md"
          onPointerDownOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>A newer IssueHub is available</DialogTitle>
            <DialogDescription>
              Version {offer?.version} is in the updates folder. Update now to
              close IssueHub and open that setup program, or postpone it.
            </DialogDescription>
          </DialogHeader>
          {message ? (
            <p className="text-sm text-destructive" role="alert">
              {message}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onPostpone}
            >
              Postpone
            </Button>
            <Button type="button" disabled={busy} onClick={onInstall}>
              {busy ? "Opening setup…" : "Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
