const { AppError } = require("./db.cjs")

const MAX_EXPORT_CHARS = 64 * 1024 * 1024

function parseL5xNames(xml) {
  if (typeof xml !== "string" || !xml.trim()) {
    throw new AppError("The Logix export was empty.")
  }
  if (xml.length > MAX_EXPORT_CHARS) {
    throw new AppError("That Logix export is too large to read program names from.")
  }
  const programs = []
  const routines = []
  const seenPrograms = new Set()
  const seenRoutines = new Set()
  const programStack = []
  let programDepth = 0
  let aoiDepth = 0
  const tags =
    /<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<\/?([A-Za-z_][\w:.-]*)\b([^>]*?)>/g
  let match
  while ((match = tags.exec(xml))) {
    if (!match[1]) continue
    const local = match[1].includes(":")
      ? match[1].slice(match[1].indexOf(":") + 1)
      : match[1]
    const closing = match[0].startsWith("</")
    const selfClosing = /\/>$/.test(match[0])
    if (local === "AddOnInstructionDefinition") {
      if (closing) aoiDepth = Math.max(0, aoiDepth - 1)
      else if (!selfClosing) aoiDepth += 1
      continue
    }
    if (local === "Program") {
      if (closing) {
        if (programDepth > 0) {
          programDepth -= 1
          programStack.pop()
        }
        continue
      }
      const name = attribute(match[2], "Name")
      if (aoiDepth === 0) remember(programs, seenPrograms, name)
      if (!selfClosing) {
        programDepth += 1
        programStack.push(aoiDepth === 0 ? name : "")
      }
      continue
    }
    if (local === "Routine" && !closing && aoiDepth === 0) {
      const program = programStack.at(-1) || ""
      rememberRoutine(routines, seenRoutines, program, attribute(match[2], "Name"))
    }
  }
  return { programs, routines }
}

function rememberRoutine(list, seen, program, name) {
  if (!program || !name) return
  const key = `${program.toLocaleLowerCase()}\0${name.toLocaleLowerCase()}`
  if (seen.has(key)) return
  seen.add(key)
  list.push({ program, name })
}

function remember(list, seen, name) {
  if (!name) return
  const key = name.toLocaleLowerCase()
  if (seen.has(key)) return
  seen.add(key)
  list.push(name)
}

function attribute(text, key) {
  if (!text) return ""
  const found = new RegExp(`\\b${key}\\s*=\\s*"([^"]*)"`).exec(text)
  if (!found) return ""
  return decodeXml(found[1]).trim()
}

function decodeXml(value) {
  return value
    .replace(/&#(\d+);/g, (_, digits) => String.fromCodePoint(Number(digits)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

module.exports = { parseL5xNames }
