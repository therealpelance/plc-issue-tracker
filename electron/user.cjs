const os = require("node:os")

function currentUser() {
  const info = os.userInfo()
  const name = typeof info.username === "string" ? info.username.trim() : ""
  if (!name || /[\u0000-\u001F\u007F]/.test(name) || name.length > 80) {
    throw new Error("Could not read the logged-in user.")
  }
  if (process.platform === "win32") {
    const domain = process.env.USERDOMAIN
    const computer = process.env.COMPUTERNAME
    if (
      domain &&
      computer &&
      domain.toLowerCase() !== computer.toLowerCase() &&
      !/[\u0000-\u001F\u007F]/.test(domain)
    ) {
      return `${domain}\\${name}`.slice(0, 120)
    }
  }
  return name
}

module.exports = { currentUser }
