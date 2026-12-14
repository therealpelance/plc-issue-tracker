#!/usr/bin/env -S node --experimental-sqlite --disable-warning=ExperimentalWarning
import { createRequire } from "node:module"
import path from "node:path"
import process from "node:process"

const require = createRequire(import.meta.url)
const db = require("../electron/db.cjs")
const { currentUser } = require("../electron/user.cjs")

const HELP = `IssueHub adds projects, programs, routines, and issues to the shared database file, and lists the issues, programs, and routines on a project.

Usage
  issuehub --database <file> add project <name>
  issuehub --database <file> add program --project <project> <name>
  issuehub --database <file> add routine --project <project> --program <program> <name>
  issuehub --database <file> add issue --project <project> --name <name> [options]
  issuehub --database <file> list issues --project <project>
  issuehub --database <file> list programs --project <project>
  issuehub --database <file> list routines --project <project>

The database file is the same one IssueHub opens from Database settings.
Set ISSUEHUB_DATABASE to avoid repeating --database.

Issue options
  --description <text>
  --program <name>     A program already on that project
  --routine <name>     A routine in that program. If the name exists once on the project, --program can be omitted
  --rung <number>
  --type <name>        Bug, New feature, or Change. Defaults to Bug
  --priority <level>   Low, Medium, High, or Critical. Defaults to Medium
  --due <MM/DD/YYYY>   Optional

Examples
  issuehub --database /mnt/plc/issuehub.sqlite add project "Line 3 Packer"
  issuehub --database /mnt/plc/issuehub.sqlite add program --project "Line 3 Packer" MainProgram
  issuehub --database /mnt/plc/issuehub.sqlite add routine --project "Line 3 Packer" --program MainProgram AutoCycle
  issuehub --database /mnt/plc/issuehub.sqlite add issue --project "Line 3 Packer" \\
    --name "Conveyor will not restart" --program MainProgram --routine AutoCycle --rung 14
  issuehub --database /mnt/plc/issuehub.sqlite list issues --project "Line 3 Packer"
  issuehub --database /mnt/plc/issuehub.sqlite list programs --project "Line 3 Packer"
  issuehub --database /mnt/plc/issuehub.sqlite list routines --project "Line 3 Packer"
`

const command = parse(process.argv.slice(2))
if (command.help || command.action === null) {
  console.log(HELP.trim())
  process.exit(command.help ? 0 : 1)
}

try {
  run(command)
} catch (error) {
  console.error(error instanceof Error && error.message ? error.message : "Something went wrong.")
  process.exitCode = 1
} finally {
  db.closeDatabase()
}

function run(command) {
  if (!command.database) {
    throw new Error("Pass the database file with --database or ISSUEHUB_DATABASE.")
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(command.database)) {
    throw new Error("Pass the database file path, not a web address.")
  }
  db.openDatabase(path.resolve(command.database), { readOnly: command.verb === "list" })
  if (command.verb === "list" && command.action === "programs") listOptions(command, "program")
  else if (command.verb === "list" && command.action === "routines") {
    listOptions(command, "routine")
  } else if (command.verb === "list") listIssues(command)
  else if (command.action === "project") addProject(command)
  else if (command.action === "program") addProgram(command)
  else if (command.action === "routine") addRoutine(command)
  else addIssue(command)
}

function listIssues(command) {
  const project = requireProject(command)
  const issues = db.listIssues(project.id)
  if (issues.length === 0) {
    console.log(`No issues on "${project.name}".`)
    return
  }
  const noun = issues.length === 1 ? "issue" : "issues"
  console.log(`${issues.length} ${noun} on "${project.name}"`)
  for (const issue of issues) {
    console.log("")
    console.log(issue.name)
    console.log(`  ${describeIssue(issue)}`)
    console.log(`  id: ${issue.id}`)
  }
}

function listOptions(command, label) {
  const project = requireProject(command)
  const options =
    label === "program" ? db.listPrograms(project.id) : db.listRoutines(project.id)
  const plural = label === "program" ? "programs" : "routines"
  if (options.length === 0) {
    console.log(`No ${plural} on "${project.name}".`)
    return
  }
  const noun = options.length === 1 ? label : plural
  console.log(`${options.length} ${noun} on "${project.name}"`)
  for (const option of options) {
    console.log("")
    console.log(option.name)
    if (label === "routine") {
      console.log(`  program: ${option.programName ?? "(none)"}`)
    }
    console.log(`  id: ${option.id}`)
  }
}

function describeIssue(issue) {
  const parts = [
    issue.status,
    issue.typeName ?? "Type",
    priorityLabel(issue.priority),
  ]
  if (issue.programName) parts.push(issue.programName)
  if (issue.routineName) parts.push(issue.routineName)
  if (issue.rung) parts.push(`rung ${issue.rung}`)
  if (issue.dueDate) parts.push(`due ${formatDue(issue.dueDate)}`)
  return parts.join(" · ")
}

function priorityLabel(value) {
  const name = String(value || "medium")
  return name.charAt(0).toUpperCase() + name.slice(1)
}

function formatDue(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  return `${match[2]}/${match[3]}/${match[1]}`
}

function addProject(command) {
  const name = requiredName(command, "Pass the project name.")
  const project = db.createProject(name)
  console.log(`Added project "${project.name}"`)
  console.log(`id: ${project.id}`)
}

function addProgram(command) {
  const project = requireProject(command)
  const name = requiredName(command, "Pass the program name.")
  const program = db.createProgram(project.id, name)
  console.log(`Added program "${program.name}" to "${project.name}"`)
  console.log(`id: ${program.id}`)
}

function addRoutine(command) {
  const project = requireProject(command)
  if (!command.program) throw new Error("Pass the program with --program.")
  const program = findNamed(
    db.listPrograms(project.id),
    command.program,
    "program",
    project.name
  )
  const name = requiredName(command, "Pass the routine name.")
  const routine = db.createRoutine(project.id, program.id, name)
  console.log(
    `Added routine "${routine.name}" to program "${program.name}" on "${project.name}"`
  )
  console.log(`id: ${routine.id}`)
}

function addIssue(command) {
  const project = requireProject(command)
  const name = requiredName(command, "Pass the issue name with --name.")
  const programs = db.listPrograms(project.id)
  const routines = db.listRoutines(project.id)
  const program = command.program
    ? findNamed(programs, command.program, "program", project.name)
    : null
  const routine = command.routine
    ? findRoutine(routines, command.routine, program, project.name)
    : null
  const type = findType(command.type)
  const issue = db.createIssue(
    {
      projectId: project.id,
      name,
      description: command.description ?? "",
      programId: program ? program.id : null,
      routineId: routine ? routine.id : null,
      rung: command.rung ?? "",
      typeId: type.id,
      status: "open",
      priority: command.priority,
      dueDate: command.due,
    },
    currentUser()
  )
  console.log(`Added issue "${issue.name}" to "${project.name}"`)
  console.log(`id: ${issue.id}`)
}

function requireProject(command) {
  if (!command.project) throw new Error("Pass the project with --project.")
  return findProject(command.project)
}

function requiredName(command, message) {
  const name = command.name ?? ""
  if (!name.trim()) throw new Error(message)
  return name
}

function findProject(token) {
  const projects = db.listProjects()
  const byId = projects.find((project) => project.id === token)
  if (byId) return byId
  const matches = projects.filter((project) => sameName(project.name, token))
  if (matches.length === 1) return matches[0]
  if (matches.length === 0) throw new Error(`No project named "${token}".`)
  throw new Error(
    `More than one project is named "${token}". Pass one of these ids with --project:\n${matches
      .map((project) => `${project.id}  ${project.name}`)
      .join("\n")}`
  )
}

function findRoutine(routines, token, program, projectName) {
  const byId = routines.find((routine) => routine.id === token)
  if (byId) {
    if (program && byId.programId !== program.id) {
      throw new Error(
        `Routine "${byId.name}" is not in program "${program.name}".`
      )
    }
    return byId
  }
  const named = routines.filter((routine) => sameName(routine.name, token))
  const scoped = program
    ? named.filter((routine) => routine.programId === program.id)
    : named
  if (scoped.length === 1) return scoped[0]
  if (program && scoped.length === 0) {
    throw new Error(`No routine named "${token}" in program "${program.name}".`)
  }
  if (scoped.length === 0) {
    throw new Error(
      `No routine named "${token}" on "${projectName}". Add it before using it on an issue.`
    )
  }
  throw new Error(
    `More than one routine is named "${token}". Pass --program so IssueHub knows which one.`
  )
}

function findNamed(options, token, label, projectName) {
  const byId = options.find((option) => option.id === token)
  if (byId) return byId
  const matches = options.filter((option) => sameName(option.name, token))
  if (matches.length === 1) return matches[0]
  throw new Error(
    `No ${label} named "${token}" on "${projectName}". Add it before using it on an issue.`
  )
}

function findType(token) {
  const types = db.listTypes()
  const wanted = token && token.trim() ? token.trim() : "Bug"
  const byId = types.find((type) => type.id === wanted)
  if (byId) return byId
  const matches = types.filter((type) => sameName(type.name, wanted))
  if (matches.length === 1) return matches[0]
  throw new Error(
    `No issue type named "${wanted}". Types are Bug, New feature, and Change, plus any type added in IssueHub.`
  )
}

function sameName(left, right) {
  return left.localeCompare(right, undefined, { sensitivity: "accent" }) === 0
}

function parse(argv) {
  const command = {
    help: false,
    database: process.env.ISSUEHUB_DATABASE || "",
    verb: null,
    action: null,
    project: "",
    name: "",
    description: "",
    program: "",
    routine: "",
    rung: "",
    type: "",
    priority: "",
    due: "",
  }
  const positionals = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === "--help" || arg === "-h") {
      command.help = true
      continue
    }
    if (arg === "--database" || arg === "-d") {
      command.database = readValue(argv, index, arg)
      index += 1
      continue
    }
    if (arg === "--project" || arg === "-p") {
      command.project = readValue(argv, index, arg)
      index += 1
      continue
    }
    const valued = {
      "--name": "name",
      "--description": "description",
      "--program": "program",
      "--routine": "routine",
      "--rung": "rung",
      "--type": "type",
      "--priority": "priority",
      "--due": "due",
    }[arg]
    if (valued) {
      command[valued] = readValue(argv, index, arg)
      index += 1
      continue
    }
    if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}.`)
    positionals.push(arg)
  }
  if (command.help && positionals.length === 0) return command
  const nouns = {
    add: ["project", "program", "routine", "issue"],
    list: ["issues", "programs", "routines"],
  }
  const noun = nouns[positionals[0]]
  if (!noun || !noun.includes(positionals[1])) {
    command.action = null
    return command
  }
  command.verb = positionals[0]
  command.action = positionals[1]
  const extra = positionals.slice(2)
  if (command.verb === "list") {
    if (extra.length > 0) throw new Error("Pass the project with --project.")
    return command
  }
  if (extra.length > 1) throw new Error("Pass one name after the command.")
  if (extra.length === 1) {
    if (command.name && command.name !== extra[0]) {
      throw new Error("Pass the name once, either as --name or after the command.")
    }
    command.name = extra[0]
  }
  return command
}

function readValue(argv, index, flag) {
  const value = argv[index + 1]
  if (value === undefined || value.startsWith("-")) {
    throw new Error(`Pass a value after ${flag}.`)
  }
  return value
}
