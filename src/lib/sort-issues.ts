import type { Issue, IssueStatus } from "@/lib/types"

export type IssueSort =
  "recent" | "type" | "program" | "routine" | "rung" | "status"

const STATUS_RANK: Record<IssueStatus, number> = {
  open: 0,
  resolved: 1,
}

export function sortIssues(
  issues: Issue[],
  key: IssueSort,
  ascending: boolean
): Issue[] {
  return [...issues].sort((left, right) => {
    const compared = compareIssues(left, right, key, ascending)
    if (compared !== 0) return compared
    const byName = left.name.localeCompare(right.name, undefined, {
      sensitivity: "base",
    })
    if (byName !== 0) return byName
    return left.id.localeCompare(right.id)
  })
}

export function sortDirectionLabel(key: IssueSort, ascending: boolean): string {
  if (key === "recent") return ascending ? "Oldest" : "Newest"
  if (key === "rung") return ascending ? "Low–high" : "High–low"
  if (key === "status") return ascending ? "Open first" : "Resolved first"
  return ascending ? "A–Z" : "Z–A"
}

function compareIssues(
  left: Issue,
  right: Issue,
  key: IssueSort,
  ascending: boolean
): number {
  if (key === "recent") {
    const compared = left.updatedAt.localeCompare(right.updatedAt)
    return ascending ? compared : -compared
  }
  if (key === "status") {
    const compared = STATUS_RANK[left.status] - STATUS_RANK[right.status]
    return ascending ? compared : -compared
  }
  if (key === "rung") {
    return directed(
      compareRung(left.rung, right.rung),
      ascending,
      !left.rung.trim(),
      !right.rung.trim()
    )
  }
  const leftName =
    key === "type"
      ? left.typeName
      : key === "program"
        ? left.programName
        : left.routineName
  const rightName =
    key === "type"
      ? right.typeName
      : key === "program"
        ? right.programName
        : right.routineName
  return directed(
    compareText(leftName, rightName),
    ascending,
    !leftName?.trim(),
    !rightName?.trim()
  )
}

function directed(
  compared: number,
  ascending: boolean,
  leftMissing: boolean,
  rightMissing: boolean
): number {
  if (leftMissing && rightMissing) return 0
  if (leftMissing) return 1
  if (rightMissing) return -1
  return ascending ? compared : -compared
}

function compareText(left: string | null, right: string | null): number {
  return (left ?? "").localeCompare(right ?? "", undefined, {
    sensitivity: "base",
  })
}

function compareRung(left: string, right: string): number {
  const leftNumber = leadingNumber(left)
  const rightNumber = leadingNumber(right)
  if (
    leftNumber !== null &&
    rightNumber !== null &&
    leftNumber !== rightNumber
  ) {
    return leftNumber - rightNumber
  }
  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: "base",
  })
}

function leadingNumber(value: string): number | null {
  const match = value.trim().match(/^-?\d+(?:\.\d+)?/)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isFinite(parsed) ? parsed : null
}
