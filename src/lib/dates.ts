export type Priority = "low" | "medium" | "high" | "critical"

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
]

export function priorityLabel(value: string): string {
  return PRIORITIES.find((item) => item.value === value)?.label ?? "Medium"
}

export function formatDueDate(value: string | null | undefined): string {
  if (!value) return ""
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  return `${match[2]}/${match[3]}/${match[1]}`
}

export function parseDueDate(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  const us = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  let year: number
  let month: number
  let day: number
  if (us) {
    month = Number(us[1])
    day = Number(us[2])
    year = Number(us[3])
  } else if (iso) {
    year = Number(iso[1])
    month = Number(iso[2])
    day = Number(iso[3])
  } else {
    throw new Error("Enter the due date as MM/DD/YYYY.")
  }
  if (!isRealDate(year, month, day)) {
    throw new Error("That due date is not a real date.")
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

export function isRealDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1) {
    return false
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}
