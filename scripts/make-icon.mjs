import { crc32, deflateSync } from "node:zlib"
import { writeFileSync, mkdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const size = 512
const radius = 96

function inside(x, y) {
  const px = x + 0.5
  const py = y + 0.5
  const inset = radius
  let dx = 0
  let dy = 0
  if (px < inset) dx = inset - px
  else if (px > size - inset) dx = px - (size - inset)
  if (py < inset) dy = inset - py
  else if (py > size - inset) dy = py - (size - inset)
  return dx * dx + dy * dy <= radius * radius
}

function segmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  let t = ((px - x1) * dx + (py - y1) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  const sx = x1 + t * dx - px
  const sy = y1 + t * dy - py
  return Math.sqrt(sx * sx + sy * sy)
}

function ladder(px, py) {
  const rails = [
    [176, 130, 176, 382],
    [336, 130, 336, 382],
  ]
  const rungs = [
    [176, 186, 336, 186],
    [176, 256, 336, 256],
    [176, 326, 336, 326],
  ]
  let nearest = 99
  for (const line of [...rails, ...rungs]) {
    nearest = Math.min(nearest, segmentDistance(px, py, ...line))
  }
  return nearest
}

const raw = Buffer.alloc((size * 4 + 1) * size)
for (let y = 0; y < size; y++) {
  const row = y * (size * 4 + 1)
  raw[row] = 0
  for (let x = 0; x < size; x++) {
    let r = 0
    let g = 0
    let b = 0
    let a = 0
    if (inside(x, y)) {
      r = 28
      g = 61
      b = 48
      a = 255
      if (ladder(x + 0.5, y + 0.5) <= 16) {
        r = 224
        g = 160
        b = 69
      }
    }
    const i = row + 1 + x * 4
    raw[i] = r
    raw[i + 1] = g
    raw[i + 2] = b
    raw[i + 3] = a
  }
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const typeBuf = Buffer.from(type)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0)
  return Buffer.concat([length, typeBuf, data, crcBuf])
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(size, 0)
ihdr.writeUInt32BE(size, 4)
ihdr[8] = 8
ihdr[9] = 6
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw)),
  chunk("IEND", Buffer.alloc(0)),
])

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
mkdirSync(path.join(root, "build"), { recursive: true })
writeFileSync(path.join(root, "build", "icon.png"), png)
