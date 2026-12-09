const os = require("node:os")

function accountName(value) {
  const name = typeof value === "string" ? value.trim() : ""
  const slash = Math.max(name.lastIndexOf("\\"), name.lastIndexOf("/"))
  return (slash >= 0 ? name.slice(slash + 1) : name).trim()
}

function currentUser() {
  const info = os.userInfo()
  const name = accountName(typeof info.username === "string" ? info.username : "")
  if (!name || /[\u0000-\u001F\u007F]/.test(name) || name.length > 80) {
    throw new Error("Could not read the logged-in user.")
  }
  return name
}

module.exports = { accountName, currentUser }
