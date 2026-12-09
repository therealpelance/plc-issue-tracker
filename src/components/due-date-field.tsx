import { useEffect, useId, useRef, useState } from "react"
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatDueDate, isRealDate, parseDueDate } from "@/lib/dates"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

export function DueDateField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const fieldId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const selected = readSelected(value)
  const [cursor, setCursor] = useState(
    () => selected ?? startOfMonth(new Date())
  )

  function toggleCalendar() {
    if (open) {
      setOpen(false)
      return
    }
    setCursor(readSelected(value) ?? startOfMonth(new Date()))
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    function onPointer(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Element)) return
      if (rootRef.current?.contains(target)) return
      setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("pointerdown", onPointer)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("pointerdown", onPointer)
    }
  }, [open])

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const count = new Date(year, month + 1, 0).getDate()
  const cells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: count }, (_, index) => index + 1),
  ]

  return (
    <div ref={rootRef} className="grid gap-2 sm:col-span-2">
      <Label htmlFor={fieldId}>Due date</Label>
      <div className="flex gap-2">
        <Input
          id={fieldId}
          value={value}
          placeholder="MM/DD/YYYY"
          maxLength={10}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Choose a due date"
          aria-expanded={open}
          onClick={toggleCalendar}
        >
          <Calendar />
        </Button>
      </div>
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">Optional.</p>
        {value.trim() ? (
          <button
            type="button"
            className="text-xs font-medium underline-offset-2 hover:underline"
            onClick={() => onChange("")}
          >
            Clear date
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          data-due-calendar
          className="rounded-xl bg-popover p-3 text-popover-foreground ring-1 ring-foreground/10"
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => setCursor(new Date(year, month - 1, 1))}
            >
              <ChevronLeft />
            </Button>
            <div className="text-sm font-medium">
              {cursor.toLocaleString("en-US", {
                month: "long",
                year: "numeric",
              })}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => setCursor(new Date(year, month + 1, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
            {cells.map((day, index) =>
              day === null ? (
                <div key={`empty-${index}`} />
              ) : (
                <button
                  key={day}
                  type="button"
                  className={dayClass(year, month, day, selected)}
                  onClick={() => {
                    onChange(
                      formatDueDate(
                        `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                      )
                    )
                    setOpen(false)
                  }}
                >
                  {day}
                </button>
              )
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function readSelected(value: string): Date | null {
  try {
    const iso = parseDueDate(value)
    if (!iso) return null
    const [year, month, day] = iso.split("-").map(Number)
    if (!isRealDate(year, month, day)) return null
    return new Date(year, month - 1, day)
  } catch {
    return null
  }
}

function dayClass(
  year: number,
  month: number,
  day: number,
  selected: Date | null
) {
  const chosen =
    selected !== null &&
    selected.getFullYear() === year &&
    selected.getMonth() === month &&
    selected.getDate() === day
  return chosen
    ? "rounded-md bg-primary py-1.5 text-sm text-primary-foreground"
    : "rounded-md py-1.5 text-sm hover:bg-muted"
}
