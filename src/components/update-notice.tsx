import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { UpdateOffer } from "@/lib/types"

export function UpdateNotice({
  offer,
  promptOpen,
  postponedVersion,
  message,
  busy,
  onPostpone,
  onInstall,
}: {
  offer: UpdateOffer | null
  promptOpen: boolean
  postponedVersion: string | null
  message: string | null
  busy: boolean
  onPostpone: () => void
  onInstall: () => void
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
      <Dialog open={promptOpen}>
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
