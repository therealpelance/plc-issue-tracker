import { cn } from "cn"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { THEMES, type ThemeId } from "@/lib/themes"

export function AppearanceDialog({
  themeId,
  onOpenChange,
  onChange,
}: {
  themeId: ThemeId
  onOpenChange: (open: boolean) => void
  onChange: (id: ThemeId) => void
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Appearance</DialogTitle>
          <DialogDescription>
            Choose a color scheme for this computer. Other computers keep their
            own.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2" role="radiogroup" aria-label="Color scheme">
          {THEMES.map((theme) => {
            const selected = theme.id === themeId
            return (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={cn(
                  "flex items-center gap-3 rounded-lg border px-3 py-2 text-left",
                  selected
                    ? "border-ring bg-muted ring-2 ring-ring/40"
                    : "hover:bg-muted"
                )}
                onClick={() => onChange(theme.id)}
              >
                <span className="flex shrink-0 overflow-hidden rounded-md ring-1 ring-foreground/15">
                  {theme.swatches.map((color) => (
                    <span
                      key={color}
                      className="h-8 w-4"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{theme.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {theme.description}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
