import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { unwrap } from "@/lib/api"
import { formatDate, messageOf } from "@/lib/format"
import type {
  CountRow,
  IssueHubApi,
  ReportFilters,
  ReportOptions,
  ReportResult,
  TimeGroupRow,
} from "@/lib/types"

type ReportId =
  | "resolved-list"
  | "resolved-over-time"
  | "resolved-by-project"
  | "resolved-by-type"
  | "resolved-by-program"
  | "resolved-by-routine"
  | "resolved-by-person"
  | "time-summary"
  | "time-by-day"
  | "time-by-issue"
  | "time-by-project"
  | "time-by-type"
  | "time-by-program"
  | "time-by-user"
  | "time-log"

const REPORTS: { id: ReportId; label: string; group: string; editorOnly?: boolean }[] = [
  { id: "resolved-list", label: "Resolved issues", group: "Issues resolved" },
  { id: "resolved-over-time", label: "Resolved over time", group: "Issues resolved" },
  { id: "resolved-by-project", label: "Resolved by project", group: "Issues resolved" },
  { id: "resolved-by-type", label: "Resolved by type", group: "Issues resolved" },
  { id: "resolved-by-program", label: "Resolved by program", group: "Issues resolved" },
  { id: "resolved-by-routine", label: "Resolved by routine", group: "Issues resolved" },
  { id: "resolved-by-person", label: "Resolved by person", group: "Issues resolved" },
  { id: "time-summary", label: "Time summary", group: "Time spent" },
  { id: "time-by-day", label: "Time by day", group: "Time spent" },
  { id: "time-by-issue", label: "Time by issue", group: "Time spent" },
  { id: "time-by-project", label: "Time by project", group: "Time spent" },
  { id: "time-by-type", label: "Time by type", group: "Time spent" },
  { id: "time-by-program", label: "Time by program", group: "Time spent" },
  { id: "time-by-user", label: "Time by user", group: "Time spent", editorOnly: true },
  { id: "time-log", label: "Time log", group: "Time spent" },
]

const CHART_COLORS = [
  "var(--primary)",
  "oklch(0.62 0.12 55)",
  "oklch(0.55 0.1 230)",
  "oklch(0.58 0.12 25)",
  "oklch(0.5 0.08 300)",
  "oklch(0.62 0.1 140)",
  "oklch(0.45 0.06 80)",
  "oklch(0.7 0.08 200)",
]

function todayLabel() {
  return formatDate(new Date().toISOString())
}

function daysAgoLabel(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return formatDate(date.toISOString())
}

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`
  if (minutes > 0) return `${minutes}m ${String(rest).padStart(2, "0")}s`
  return `${rest}s`
}

function formatDay(day: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return day
  return `${match[2]}/${match[3]}/${match[1]}`
}

function emptyFilters(): ReportFilters {
  return {
    from: daysAgoLabel(29),
    to: todayLabel(),
    projectId: null,
    programId: null,
    routineId: null,
    typeId: null,
    programName: null,
    routineName: null,
    usernames: [],
  }
}

export function ReportsView({ api }: { api: IssueHubApi }) {
  const [options, setOptions] = useState<ReportOptions | null>(null)
  const [filters, setFilters] = useState<ReportFilters>(emptyFilters)
  const [draftFrom, setDraftFrom] = useState(filters.from)
  const [draftTo, setDraftTo] = useState(filters.to)
  const [reportId, setReportId] = useState<ReportId>("resolved-list")
  const [result, setResult] = useState<ReportResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    void unwrap(api.reportOptions())
      .then((next) => {
        if (!cancelled) setOptions(next)
      })
      .catch((caught) => {
        if (!cancelled) setError(messageOf(caught))
      })
    return () => {
      cancelled = true
    }
  }, [api, reload])

  useEffect(() => {
    let cancelled = false
    void unwrap(api.runReport(filters))
      .then((next) => {
        if (cancelled) return
        setResult(next)
        setError(null)
        setLoading(false)
      })
      .catch((caught) => {
        if (cancelled) return
        setResult(null)
        setError(messageOf(caught))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [api, filters, reload])

  const editor = options?.editor === true || result?.editor === true
  const reports = REPORTS.filter((report) => editor || !report.editorOnly)
  const selected = reports.find((report) => report.id === reportId) ?? reports[0]

  const programs = useMemo(() => {
    if (!options) return []
    if (filters.projectId) {
      return options.programs.filter((program) => program.projectId === filters.projectId)
    }
    const names = new Map<string, string>()
    for (const program of options.programs) {
      const key = program.name.toLowerCase()
      if (!names.has(key)) names.set(key, program.name)
    }
    return [...names.values()].map((name) => ({ id: name, name, projectId: "" }))
  }, [filters.projectId, options])

  const routines = useMemo(() => {
    if (!options) return []
    let rows = options.routines
    if (filters.projectId) {
      rows = rows.filter((routine) => routine.projectId === filters.projectId)
    }
    if (filters.programId) {
      rows = rows.filter((routine) => routine.programId === filters.programId)
    } else if (filters.programName) {
      const programIds = new Set(
        options.programs
          .filter(
            (program) =>
              program.name.toLowerCase() === filters.programName?.toLowerCase()
          )
          .map((program) => program.id)
      )
      rows = rows.filter(
        (routine) => routine.programId !== null && programIds.has(routine.programId)
      )
    }
    if (filters.projectId && filters.programId) return rows
    const names = new Map<string, (typeof rows)[number]>()
    for (const routine of rows) {
      const key = routine.name.toLowerCase()
      if (!names.has(key)) names.set(key, routine)
    }
    return [...names.values()]
  }, [filters.programId, filters.programName, filters.projectId, options])

  function applyDates() {
    setFilters((current) => ({ ...current, from: draftFrom.trim(), to: draftTo.trim() }))
  }

  function changeProject(value: string) {
    setFilters((current) => ({
      ...current,
      projectId: value === "all" ? null : value,
      programId: null,
      routineId: null,
      programName: null,
      routineName: null,
    }))
  }

  function changeProgram(value: string) {
    setFilters((current) => {
      if (value === "all") {
        return { ...current, programId: null, programName: null, routineId: null, routineName: null }
      }
      if (current.projectId) {
        return { ...current, programId: value, programName: null, routineId: null, routineName: null }
      }
      return { ...current, programId: null, programName: value, routineId: null, routineName: null }
    })
  }

  function changeRoutine(value: string) {
    setFilters((current) => {
      if (value === "all") {
        return { ...current, routineId: null, routineName: null }
      }
      if (current.projectId && current.programId) {
        return { ...current, routineId: value, routineName: null }
      }
      return { ...current, routineId: null, routineName: value }
    })
  }

  const programValue = filters.projectId
    ? (filters.programId ?? "all")
    : (filters.programName ?? "all")
  const routineValue =
    filters.projectId && filters.programId
      ? (filters.routineId ?? "all")
      : (filters.routineName ?? "all")

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Reports</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Resolved issues and time spent, filtered by date, project, program,
              routine, and type.
            </p>
          </div>
          <Button variant="outline" onClick={() => setReload((value) => value + 1)}>
            Refresh
          </Button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="report-from">From</Label>
            <Input
              id="report-from"
              value={draftFrom}
              placeholder="MM/DD/YYYY"
              onChange={(event) => setDraftFrom(event.target.value)}
              onBlur={applyDates}
              onKeyDown={(event) => {
                if (event.key === "Enter") applyDates()
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="report-to">To</Label>
            <Input
              id="report-to"
              value={draftTo}
              placeholder="MM/DD/YYYY"
              onChange={(event) => setDraftTo(event.target.value)}
              onBlur={applyDates}
              onKeyDown={(event) => {
                if (event.key === "Enter") applyDates()
              }}
            />
          </div>
          <FilterSelect
            label="Project"
            value={filters.projectId ?? "all"}
            onChange={changeProject}
            options={options?.projects ?? []}
          />
          <FilterSelect
            label="Program"
            value={programValue}
            onChange={changeProgram}
            options={programs}
          />
          <FilterSelect
            label="Routine"
            value={routineValue}
            onChange={changeRoutine}
            options={routines}
          />
          <FilterSelect
            label="Type"
            value={filters.typeId ?? "all"}
            onChange={(value) =>
              setFilters((current) => ({
                ...current,
                typeId: value === "all" ? null : value,
              }))
            }
            options={options?.types ?? []}
          />
          {editor ? (
            <UserFilter
              users={options?.users ?? []}
              selected={filters.usernames}
              onChange={(usernames) =>
                setFilters((current) => ({ ...current, usernames }))
              }
            />
          ) : null}
        </div>
        {!editor ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Time reports show your own time. Combined totals include time recorded
            by everyone.
          </p>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Leave every user unchecked to include everyone. Resolved reports use
            who resolved the issue. Time reports use who recorded the time.
          </p>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav className="flex max-h-40 min-h-0 shrink-0 flex-col overflow-hidden border-b md:max-h-none md:w-56 md:border-r md:border-b-0">
          <div className="min-h-0 flex-1 overflow-y-auto p-3 md:space-y-4">
            {["Issues resolved", "Time spent"].map((group) => (
              <div key={group} className="min-w-40">
                <div className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {group}
                </div>
                <div className="flex gap-1 md:block md:space-y-0.5">
                  {reports
                    .filter((report) => report.group === group)
                    .map((report) => (
                      <button
                        key={report.id}
                        type="button"
                        className={`block w-full rounded-md px-2 py-1.5 text-left text-sm whitespace-nowrap ${
                          selected?.id === report.id
                            ? "bg-muted font-medium"
                            : "hover:bg-muted/70"
                        }`}
                        onClick={() => setReportId(report.id)}
                      >
                        {report.label}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {loading && !result ? (
            <p className="text-sm text-muted-foreground">Loading reports…</p>
          ) : null}
          {result && selected ? (
            <ReportBody reportId={selected.id} title={selected.label} result={result} />
          ) : null}
        </div>
      </div>
    </div>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { id: string; name: string }[]
}) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function UserFilter({
  users,
  selected,
  onChange,
}: {
  users: { username: string; fullName: string }[]
  selected: string[]
  onChange: (usernames: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("pointerdown", onPointer)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("pointerdown", onPointer)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])
  const label =
    selected.length === 0
      ? "All users"
      : selected.length === 1
        ? selected[0]
        : `${selected.length} users`

  function toggle(username: string) {
    const key = username.toLowerCase()
    if (selected.some((item) => item.toLowerCase() === key)) {
      onChange(selected.filter((item) => item.toLowerCase() !== key))
      return
    }
    onChange([...selected, username])
  }

  return (
    <div ref={box} className="relative space-y-1">
      <Label>Users</Label>
      <Button
        type="button"
        variant="outline"
        className="w-full justify-between font-normal"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </Button>
      {open ? (
        <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover p-2 shadow-md">
          {users.length === 0 ? (
            <p className="px-1 py-1 text-sm text-muted-foreground">No users yet.</p>
          ) : (
            users.map((user) => {
              const checked = selected.some(
                (item) => item.toLowerCase() === user.username.toLowerCase()
              )
              return (
                <label
                  key={user.username}
                  className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(user.username)}
                  />
                  <span>
                    {user.username}
                    {user.fullName ? (
                      <span className="text-muted-foreground"> · {user.fullName}</span>
                    ) : null}
                  </span>
                </label>
              )
            })
          )}
        </div>
      ) : null}
    </div>
  )
}

function ReportBody({
  reportId,
  title,
  result,
}: {
  reportId: ReportId
  title: string
  result: ReportResult
}) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-medium">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{summaryLine(reportId, result)}</p>
      </div>
      {reportId === "resolved-list" ? <ResolvedList result={result} /> : null}
      {reportId === "resolved-over-time" ? (
        result.resolvedCount === 0 ? (
          <Empty>No resolved issues match these filters.</Empty>
        ) : (
          <LineChart
            labels={result.resolvedByDay.map((row) => formatDay(row.day))}
            series={[
              {
                name: "Resolved",
                color: CHART_COLORS[0],
                values: result.resolvedByDay.map((row) => row.count),
              },
            ]}
          />
        )
      ) : null}
      {reportId === "resolved-by-project" ? (
        <BarChart rows={result.resolvedByProject} empty="No resolved issues match these filters." />
      ) : null}
      {reportId === "resolved-by-type" ? (
        <PieChart rows={result.resolvedByType} empty="No resolved issues match these filters." />
      ) : null}
      {reportId === "resolved-by-program" ? (
        <BarChart rows={result.resolvedByProgram} empty="No resolved issues match these filters." />
      ) : null}
      {reportId === "resolved-by-routine" ? (
        <BarChart rows={result.resolvedByRoutine} empty="No resolved issues match these filters." />
      ) : null}
      {reportId === "resolved-by-person" ? (
        <BarChart rows={result.resolvedByPerson} empty="No resolved issues match these filters." />
      ) : null}
      {reportId === "time-summary" ? <TimeSummary result={result} /> : null}
      {reportId === "time-by-day" ? <TimeByDay result={result} /> : null}
      {reportId === "time-by-issue" ? <TimeByIssue result={result} /> : null}
      {reportId === "time-by-project" ? (
        <TimeBars rows={result.timeByProject} editor={result.editor} />
      ) : null}
      {reportId === "time-by-type" ? (
        <TimePie rows={result.timeByType} editor={result.editor} />
      ) : null}
      {reportId === "time-by-program" ? (
        <TimeBars rows={result.timeByProgram} editor={result.editor} />
      ) : null}
      {reportId === "time-by-user" ? (
        <BarChart
          rows={result.timeByUser.map((row) => ({
            name: row.name,
            count: row.seconds,
            label: formatDuration(row.seconds),
          }))}
          empty="No time matches these filters."
          valueLabel={(row) => row.label ?? String(row.count)}
        />
      ) : null}
      {reportId === "time-log" ? <TimeLog result={result} /> : null}
    </section>
  )
}

function summaryLine(reportId: ReportId, result: ReportResult) {
  if (reportId.startsWith("resolved")) {
    return `${result.resolvedCount} resolved ${result.resolvedCount === 1 ? "issue" : "issues"}`
  }
  if (result.editor) return `${formatDuration(result.ownSeconds)} recorded`
  return `${formatDuration(result.ownSeconds)} yours · ${formatDuration(result.totalSeconds)} combined`
}

function Empty({ children }: { children: string }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}

function ResolvedList({ result }: { result: ReportResult }) {
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const rows = result.resolved.filter((row) => {
    if (!needle) return true
    const haystack = [
      formatDate(row.resolvedAt),
      row.name,
      row.projectName,
      row.programName ?? "",
      row.routineName ?? "",
      row.typeName ?? "",
      row.resolvedBy ?? "",
      formatDuration(row.totalSeconds),
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(needle)
  })

  if (result.resolved.length === 0) {
    return <Empty>No resolved issues match these filters.</Empty>
  }
  return (
    <div className="space-y-3">
      <div className="max-w-sm space-y-1">
        <Label htmlFor="resolved-search">Search</Label>
        <Input
          id="resolved-search"
          value={query}
          placeholder="Search resolved issues"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {needle ? (
        <p className="text-sm text-muted-foreground">
          {rows.length} of {result.resolved.length} resolved{" "}
          {result.resolved.length === 1 ? "issue" : "issues"}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <Empty>No resolved issues match that search.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Resolved</th>
                <th className="px-3 py-2 font-medium">Issue</th>
                <th className="px-3 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Program</th>
                <th className="px-3 py-2 font-medium">Routine</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Resolved by</th>
                <th className="px-3 py-2 font-medium">Total time</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(row.resolvedAt)}</td>
                  <td className="px-3 py-2">{row.name}</td>
                  <td className="px-3 py-2">{row.projectName}</td>
                  <td className="px-3 py-2">{row.programName ?? "—"}</td>
                  <td className="px-3 py-2">{row.routineName ?? "—"}</td>
                  <td className="px-3 py-2">{row.typeName ?? "—"}</td>
                  <td className="px-3 py-2">{row.resolvedBy ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {formatDuration(row.totalSeconds)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function TimeSummary({ result }: { result: ReportResult }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-lg border p-4">
        <div className="text-xs text-muted-foreground">
          {result.editor ? "Time in this report" : "Your time"}
        </div>
        <div className="mt-1 text-2xl font-semibold">{formatDuration(result.ownSeconds)}</div>
      </div>
      <div className="rounded-lg border p-4">
        <div className="text-xs text-muted-foreground">Combined time</div>
        <div className="mt-1 text-2xl font-semibold">{formatDuration(result.totalSeconds)}</div>
        <p className="mt-2 text-xs text-muted-foreground">
          {result.editor
            ? "Combined time follows the user filter."
            : "Combined time includes everyone, including you."}
        </p>
      </div>
    </div>
  )
}

function TimeByDay({ result }: { result: ReportResult }) {
  const hasTime = result.timeByDay.some((row) => row.totalSeconds > 0 || row.seconds > 0)
  if (!hasTime) return <Empty>No time matches these filters.</Empty>
  const series = result.editor
    ? [
        {
          name: "Time",
          color: CHART_COLORS[0],
          values: result.timeByDay.map((row) => row.seconds),
        },
      ]
    : [
        {
          name: "Your time",
          color: CHART_COLORS[0],
          values: result.timeByDay.map((row) => row.seconds),
        },
        {
          name: "Combined time",
          color: CHART_COLORS[1],
          values: result.timeByDay.map((row) => row.totalSeconds),
        },
      ]
  return (
    <LineChart
      labels={result.timeByDay.map((row) => formatDay(row.day))}
      series={series}
      formatValue={formatDuration}
    />
  )
}

function TimeByIssue({ result }: { result: ReportResult }) {
  if (result.timeByIssue.length === 0) {
    return <Empty>No time matches these filters.</Empty>
  }
  const chartRows = result.timeByIssue.map((row) => ({
    name: `${row.name} · ${row.projectName}`,
    count: result.editor ? row.seconds : row.totalSeconds,
    label: result.editor
      ? formatDuration(row.seconds)
      : `${formatDuration(row.seconds)} yours · ${formatDuration(row.totalSeconds)} combined`,
  }))
  return (
    <div className="space-y-4">
      <BarChart
        rows={chartRows}
        empty="No time matches these filters."
        valueLabel={(row) => row.label ?? String(row.count)}
      />
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Issue</th>
              <th className="px-3 py-2 font-medium">Project</th>
              <th className="px-3 py-2 font-medium">
                {result.editor ? "Time" : "Your time"}
              </th>
              {result.editor ? null : (
                <th className="px-3 py-2 font-medium">Combined time</th>
              )}
            </tr>
          </thead>
          <tbody>
            {result.timeByIssue.map((row) => (
              <tr key={`${row.projectName}:${row.name}`} className="border-t">
                <td className="px-3 py-2">{row.name}</td>
                <td className="px-3 py-2">{row.projectName}</td>
                <td className="px-3 py-2">{formatDuration(row.seconds)}</td>
                {result.editor ? null : (
                  <td className="px-3 py-2">{formatDuration(row.totalSeconds)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function TimeBars({ rows, editor }: { rows: TimeGroupRow[]; editor: boolean }) {
  return (
    <BarChart
      rows={rows.map((row) => ({
        name: row.name,
        count: editor ? row.seconds : row.totalSeconds,
        label: editor
          ? formatDuration(row.seconds)
          : `${formatDuration(row.seconds)} yours · ${formatDuration(row.totalSeconds)} combined`,
      }))}
      empty="No time matches these filters."
      valueLabel={(row) => row.label ?? String(row.count)}
    />
  )
}

function TimePie({ rows, editor }: { rows: TimeGroupRow[]; editor: boolean }) {
  return (
    <PieChart
      rows={rows.map((row) => ({
        name: row.name,
        count: editor ? row.seconds : row.totalSeconds,
        label: editor
          ? formatDuration(row.seconds)
          : `${formatDuration(row.totalSeconds)} combined`,
      }))}
      empty="No time matches these filters."
      valueLabel={(row) => row.label ?? String(row.count)}
    />
  )
}

function TimeLog({ result }: { result: ReportResult }) {
  if (result.timeLog.length === 0) {
    return <Empty>No time matches these filters.</Empty>
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Started</th>
            <th className="px-3 py-2 font-medium">Issue</th>
            <th className="px-3 py-2 font-medium">Project</th>
            <th className="px-3 py-2 font-medium">Program</th>
            <th className="px-3 py-2 font-medium">Routine</th>
            <th className="px-3 py-2 font-medium">Type</th>
            {result.editor ? <th className="px-3 py-2 font-medium">User</th> : null}
            <th className="px-3 py-2 font-medium">Time</th>
          </tr>
        </thead>
        <tbody>
          {result.timeLog.map((row) => (
            <tr key={row.id} className="border-t">
              <td className="px-3 py-2 whitespace-nowrap">{formatDate(row.startedAt)}</td>
              <td className="px-3 py-2">{row.issueName}</td>
              <td className="px-3 py-2">{row.projectName}</td>
              <td className="px-3 py-2">{row.programName ?? "—"}</td>
              <td className="px-3 py-2">{row.routineName ?? "—"}</td>
              <td className="px-3 py-2">{row.typeName ?? "—"}</td>
              {result.editor ? <td className="px-3 py-2">{row.username}</td> : null}
              <td className="px-3 py-2 whitespace-nowrap">
                {formatDuration(row.seconds)}
                {row.running ? " · running" : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type ChartRow = CountRow & { label?: string }

function BarChart({
  rows,
  empty,
  valueLabel,
}: {
  rows: ChartRow[]
  empty: string
  valueLabel?: (row: ChartRow) => string
}) {
  if (rows.length === 0) return <Empty>{empty}</Empty>
  const max = Math.max(...rows.map((row) => row.count), 1)
  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <div key={row.name} className="grid grid-cols-[minmax(5rem,9rem)_minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <div className="truncate" title={row.name}>
            {row.name}
          </div>
          <div className="h-3 rounded-full bg-muted">
            <div
              className="h-3 rounded-full"
              style={{
                width: `${Math.max(2, (row.count / max) * 100)}%`,
                background: CHART_COLORS[index % CHART_COLORS.length],
              }}
            />
          </div>
          <div className="min-w-16 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {valueLabel ? valueLabel(row) : row.count}
          </div>
        </div>
      ))}
    </div>
  )
}

function PieChart({
  rows,
  empty,
  valueLabel,
}: {
  rows: ChartRow[]
  empty: string
  valueLabel?: (row: ChartRow) => string
}) {
  if (rows.length === 0) return <Empty>{empty}</Empty>
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  const radius = 72
  const slices = rows.map((row, index) => {
    const startShare = rows
      .slice(0, index)
      .reduce((sum, item) => sum + (total === 0 ? 0 : item.count / total), 0)
    const share = total === 0 ? 0 : row.count / total
    return { row, index, startShare, share }
  })
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <svg viewBox="0 0 180 180" className="size-44 shrink-0" role="img" aria-label="Pie chart">
        <g transform="translate(90 90)">
          {slices.map((slice) =>
            slice.share >= 0.999 ? (
              <circle
                key={slice.row.name}
                r={radius}
                fill={CHART_COLORS[slice.index % CHART_COLORS.length]}
              />
            ) : (
              <path
                key={slice.row.name}
                d={piePath(slice.startShare, slice.share, radius)}
                fill={CHART_COLORS[slice.index % CHART_COLORS.length]}
              />
            )
          )}
        </g>
      </svg>
      <ul className="space-y-1 text-sm">
        {rows.map((row, index) => (
          <li key={row.name} className="flex items-center gap-2">
            <span
              className="size-2.5 rounded-full"
              style={{ background: CHART_COLORS[index % CHART_COLORS.length] }}
            />
            <span>{row.name}</span>
            <span className="text-muted-foreground">
              {valueLabel ? valueLabel(row) : row.count}
              {total > 0 ? ` · ${Math.round((row.count / total) * 100)}%` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function piePath(startShare: number, share: number, radius: number) {
  const start = startShare * Math.PI * 2 - Math.PI / 2
  const end = (startShare + share) * Math.PI * 2 - Math.PI / 2
  const large = share > 0.5 ? 1 : 0
  const x1 = Math.cos(start) * radius
  const y1 = Math.sin(start) * radius
  const x2 = Math.cos(end) * radius
  const y2 = Math.sin(end) * radius
  return `M 0 0 L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`
}

function LineChart({
  labels,
  series,
  formatValue,
}: {
  labels: string[]
  series: { name: string; color: string; values: number[] }[]
  formatValue?: (value: number) => string
}) {
  const width = 640
  const height = 240
  const pad = { top: 16, right: 16, bottom: 36, left: 48 }
  const max = Math.max(1, ...series.flatMap((item) => item.values))
  const innerWidth = width - pad.left - pad.right
  const innerHeight = height - pad.top - pad.bottom
  const x = (index: number) =>
    pad.left + (labels.length <= 1 ? innerWidth / 2 : (index / (labels.length - 1)) * innerWidth)
  const y = (value: number) => pad.top + innerHeight - (value / max) * innerHeight
  const tickEvery = Math.max(1, Math.ceil(labels.length / 6))

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-60 w-full" role="img" aria-label="Line chart">
        <line
          x1={pad.left}
          y1={pad.top}
          x2={pad.left}
          y2={pad.top + innerHeight}
          stroke="currentColor"
          className="text-border"
        />
        <line
          x1={pad.left}
          y1={pad.top + innerHeight}
          x2={pad.left + innerWidth}
          y2={pad.top + innerHeight}
          stroke="currentColor"
          className="text-border"
        />
        <text x={8} y={pad.top + 4} className="fill-muted-foreground text-[10px]">
          {formatValue ? formatValue(max) : max}
        </text>
        <text x={8} y={pad.top + innerHeight} className="fill-muted-foreground text-[10px]">
          0
        </text>
        {series.map((item) => {
          const points = item.values.map((value, index) => `${x(index)},${y(value)}`).join(" ")
          return (
            <g key={item.name}>
              <polyline fill="none" stroke={item.color} strokeWidth="2.5" points={points} />
              {item.values.map((value, index) => (
                <circle key={`${item.name}-${index}`} cx={x(index)} cy={y(value)} r="3" fill={item.color} />
              ))}
            </g>
          )
        })}
        {labels.map((label, index) =>
          index % tickEvery === 0 || index === labels.length - 1 ? (
            <text
              key={`${label}-${index}`}
              x={x(index)}
              y={height - 12}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {label}
            </text>
          ) : null
        )}
      </svg>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map((item) => (
          <span key={item.name} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: item.color }} />
            {item.name}
          </span>
        ))}
      </div>
    </div>
  )
}
