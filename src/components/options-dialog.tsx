import { useState } from "react"
import type { FormEvent } from "react"
import { Pencil, Trash2 } from "lucide-react"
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { messageOf } from "@/lib/format"
import type { NamedOption } from "@/lib/types"

export function OptionsDialog({
  title,
  description,
  placeholder,
  options,
  onOpenChange,
  onCreate,
  onRename,
  onDelete,
}: {
  title: string
  description: string
  placeholder: string
  options: NamedOption[]
  onOpenChange: (open: boolean) => void
  onCreate: (name: string) => Promise<void>
  onRename: (id: string, name: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function add(event: FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError("Enter a name first.")
      return
    }
    setPending(true)
    setError(null)
    try {
      await onCreate(trimmed)
      setName("")
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={add} className="flex gap-2">
          <Input
            value={name}
            placeholder={placeholder}
            aria-label={placeholder}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" disabled={pending}>
            Add
          </Button>
        </form>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="max-h-64 space-y-1 overflow-y-auto">
          {options.length === 0 ? (
            <li className="px-1 py-6 text-center text-sm text-muted-foreground">
              None yet. Add the first one above.
            </li>
          ) : (
            options.map((option) => (
              <OptionRow
                key={option.id}
                option={option}
                onRename={onRename}
                onDelete={onDelete}
              />
            ))
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

function OptionRow({
  option,
  onRename,
  onDelete,
}: {
  option: NamedOption
  onRename: (id: string, name: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(option.name)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed) {
      setError("Enter a name.")
      return
    }
    setPending(true)
    setError(null)
    try {
      await onRename(option.id, trimmed)
      setEditing(false)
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
      await onDelete(option.id)
      setConfirming(false)
    } catch (caught) {
      setConfirming(false)
      setError(messageOf(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <li className="rounded-lg px-2 py-1.5 hover:bg-muted">
      {editing ? (
        <form onSubmit={save} className="flex gap-2">
          <Input
            value={draft}
            aria-label={`Rename ${option.name}`}
            maxLength={80}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={pending}>
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setEditing(false)
              setDraft(option.name)
              setError(null)
            }}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">
            {option.name}
          </span>
          {option.builtin ? (
            <span className="text-xs text-muted-foreground">Built in</span>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Rename ${option.name}`}
                onClick={() => setEditing(true)}
              >
                <Pencil />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete ${option.name}`}
                onClick={() => setConfirming(true)}
              >
                <Trash2 />
              </Button>
            </>
          )}
        </div>
      )}
      {error ? (
        <p className="pt-1 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {option.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Issues that already use this name need to be changed first.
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
    </li>
  )
}
