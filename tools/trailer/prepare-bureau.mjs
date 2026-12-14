// OUTIL (hors jeu) : prépare le décor du trailer de sortie, une image du
// bureau (PC vintage + téléphone) dont les deux écrans sont d'un vert uni.
//
//   node tools/trailer/prepare-bureau.mjs "C:/.../sortie/photo/bureau.jpg"
//
// Écrit à côté de l'image :
//   bureau.png   l'image, écrans rendus transparents (bords adoucis, vert
//                des bords et des reflets retiré)
//   bureau.json  taille de l'image, rectangle de chaque écran (le plus grand
//                = moniteur, l'autre = téléphone) et inclinaison du téléphone
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import ff from 'ffmpeg-static'

const src = path.resolve(process.argv[2])
const outDir = path.dirname(src)
const info = (() => {
  try {
    execFileSync(ff, ['-i', src], { stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    return String(e.stderr)
  }
  return ''
})()
const [, W, H] = info.match(/, (\d{2,5})x(\d{2,5})/).map(Number)
const rgb = execFileSync(ff, ['-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: W * H * 3 + 1024 })

// « Vert » : de combien le vert dépasse le rouge et le bleu
const greenness = (i) => rgb[i * 3 + 1] - Math.max(rgb[i * 3], rgb[i * 3 + 2])

// Zones d'un vert franc, reliées (remplissage par pile)
const STRONG = 70
const label = new Int32Array(W * H).fill(-1)
const regions = []
for (let start = 0; start < W * H; start++) {
  if (label[start] !== -1 || greenness(start) < STRONG) continue
  const id = regions.length
  const r = { id, count: 0, x0: W, y0: H, x1: 0, y1: 0, pixels: [] }
  const stack = [start]
  label[start] = id
  while (stack.length) {
    const p = stack.pop()
    const x = p % W
    const y = (p - x) / W
    r.count++
    r.pixels.push(p)
    if (x < r.x0) r.x0 = x
    if (x > r.x1) r.x1 = x
    if (y < r.y0) r.y0 = y
    if (y > r.y1) r.y1 = y
    for (const q of [p - 1, p + 1, p - W, p + W]) {
      if (q < 0 || q >= W * H || label[q] !== -1) continue
      if (Math.abs((q % W) - x) > 1) continue
      if (greenness(q) < STRONG) continue
      label[q] = id
      stack.push(q)
    }
  }
  regions.push(r)
}
const screens = regions.sort((a, b) => b.count - a.count).slice(0, 2)
if (screens.length < 2) throw new Error('deux écrans verts attendus')
const [monitor, phone] = screens

// Inclinaison du téléphone : pente du bord haut (premier pixel vert de
// chaque colonne), par moindres carrés sur la partie centrale
function tilt(r) {
  const tops = new Map()
  for (const p of r.pixels) {
    const x = p % W
    const y = (p - x) / W
    if (!tops.has(x) || y < tops.get(x)) tops.set(x, y)
  }
  const xs = [...tops.keys()].filter((x) => x > r.x0 + (r.x1 - r.x0) * 0.2 && x < r.x1 - (r.x1 - r.x0) * 0.2)
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length
  const my = xs.reduce((s, x) => s + tops.get(x), 0) / xs.length
  let num = 0
  let den = 0
  for (const x of xs) {
    num += (x - mx) * (tops.get(x) - my)
    den += (x - mx) ** 2
  }
  return Math.atan(num / den)
}

// Transparence : dans un cadre un peu plus grand que chaque écran, plus
// c'est vert, plus c'est transparent ; partout ailleurs, le vert qui
// déborde (reflets sur le bureau) est ramené vers le neutre
const rgba = Buffer.alloc(W * H * 4)
const MARGIN = 6
const inBox = (x, y, r) => x >= r.x0 - MARGIN && x <= r.x1 + MARGIN && y >= r.y0 - MARGIN && y <= r.y1 + MARGIN
for (let i = 0; i < W * H; i++) {
  const x = i % W
  const y = (i - x) / W
  let r = rgb[i * 3]
  let g = rgb[i * 3 + 1]
  let b = rgb[i * 3 + 2]
  let a = 255
  const gr = g - Math.max(r, b)
  if (screens.some((s) => inBox(x, y, s))) {
    a = Math.round(255 * Math.min(1, Math.max(0, 1 - (gr - 25) / 45)))
  }
  if (gr > 4) g = Math.max(r, b) + 4
  rgba[i * 4] = r
  rgba[i * 4 + 1] = g
  rgba[i * 4 + 2] = b
  rgba[i * 4 + 3] = a
}
execFileSync(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-i', '-', path.join(outDir, 'bureau.png')], { input: rgba, maxBuffer: 1 << 20 })

const box = (r) => ({ x: r.x0, y: r.y0, w: r.x1 - r.x0 + 1, h: r.y1 - r.y0 + 1 })
const meta = { width: W, height: H, monitor: box(monitor), phone: { ...box(phone), tilt: tilt(phone) } }
fs.writeFileSync(path.join(outDir, 'bureau.json'), JSON.stringify(meta, null, 2))
console.log(meta)
