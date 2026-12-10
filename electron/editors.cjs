const fs = require("node:fs")
const path = require("node:path")
const { accountName } = require("./user.cjs")

const FILE_NAME = "issuehub-user-editors.txt"

const TEMPLATE = `# People who can edit users in IssueHub.
# Put one account name on each line, without a domain.
# A line that starts with # is a note and is ignored.
# Save this file. The next time that person opens IssueHub, the change applies.
# A new installer is not required.
`

function editorsFile(databasePath) {
  if (typeof databasePath !== "string" || !databasePath.trim()) return ""
  return path.join(path.dirname(databasePath), FILE_NAME)
}

function ensureFile(filePath) {
  if (!filePath || fs.existsSync(filePath)) return
  try {
    fs.writeFileSync(filePath, TEMPLATE, { encoding: "utf8", flag: "wx" })
  } catch (error) {
    if (error && error.code === "EEXIST") return
    throw error
  }
}

function parseEditors(text) {
  const names = []
  const seen = new Set()
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith("#")) continue
    const name = accountName(line)
    if (!name || /[\u0000-\u001F\u007F]/.test(name) || name.length > 80) continue
    const key = name.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names
}

function readEditors(filePath) {
  try {
    return parseEditors(fs.readFileSync(filePath, "utf8"))
  } catch (error) {
    if (error && error.code === "ENOENT") return []
    throw error
  }
}

function allowsEdit(username, names) {
  const name = accountName(typeof username === "string" ? username : "")
  if (!name) return false
  return names.some((editor) => sameName(editor, name))
}

function sameName(left, right) {
  return left.localeCompare(right, undefined, { sensitivity: "accent" }) === 0
}

module.exports = {
  FILE_NAME,
  TEMPLATE,
  editorsFile,
  ensureFile,
  parseEditors,
  readEditors,
  allowsEdit,
}
