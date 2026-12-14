// OUTIL (hors jeu) : prépare la photo du moniteur vintage du trailer de
// sortie. Rend transparents le fond blanc (remplissage depuis les bords) et
// l'écran noir (remplissage depuis le centre), pour poser le moniteur sur le
// décor et glisser la vidéo du jeu SOUS la photo : le boîtier cache les
// bords de la vidéo et donne à l'écran la forme bombée du tube.
//
//   node tools/trailer/prepare-moniteur.mjs photo.jpg dossier-de-sortie
//
// Sorties : moniteur.png (RGBA, recadré au moniteur), ecran-masque.png
// (blanc = écran, même cadre) et moniteur.json (taille, rectangle de l'écran).
//
// Photo : « TVM MD-3 pre-VGA monitor, front », Pratyeka, Wikimedia Commons,
// CC BY-SA 4.0 (https://commons.wikimedia.org/wiki/File:Tvm-md-3-prevga-monitor-front.jpg).
// Ce qui la reprend doit la créditer (voir le carton du trailer).
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import ff from 'ffmpeg-static'

const [photo, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
// Taille de l'image (lue dans le message d'ffmpeg)
const info = (() => {
  try {
    execFileSync(ff, ['-i', photo], { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (e) {
    return String(e.stderr)
  }
  return ''
})()
const [, W, H] = /(\d{3,5})x(\d{3,5})/.exec(info).map(Number)
const rgb = execFileSync(ff, ['-v', 'error', '-i', photo, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 30 })

const lum = (i) => (rgb[i * 3] + rgb[i * 3 + 1] + rgb[i * 3 + 2]) / 3
const minc = (i) => Math.min(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])

// Remplissage (pile) des pixels voisins qui vérifient `inside`
function flood(seeds, inside) {
  const seen = new Uint8Array(W * H)
  const stack = []
  for (const s of seeds) if (inside(s)) {
    seen[s] = 1
    stack.push(s)
  }
  while (stack.length) {
    const i = stack.pop()
    const x = i % W
    const y = (i / W) | 0
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
      if (j >= 0 && !seen[j] && inside(j)) {
        seen[j] = 1
        stack.push(j)
      }
    }
  }
  return seen
}

// Fond : blanc pur, depuis tout le tour de l'image
const border = []
for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x)
for (let y = 0; y < H; y++) border.push(y * W, y * W + W - 1)
const background = flood(border, (i) => minc(i) >= 246)
// Écran : noir, depuis le centre de l'image
const screen = flood([((H / 2) | 0) * W + ((W / 2) | 0)], (i) => lum(i) <= 26)

// Le moniteur lui-même : la pièce d'un seul tenant qui touche le boîtier, à
// gauche de l'écran (écarte les petits restes isolés : bruit de la photo)
const body = flood([((H / 2) | 0) * W + Math.round(W * 0.06)], (i) => !background[i] && !screen[i])
for (let i = 0; i < W * H; i++) if (!body[i] && !screen[i]) background[i] = 1

// Alpha : 0 sur le fond et l'écran ; bords adoucis d'un pixel (anticrénelage)
const alpha = new Uint8Array(W * H).fill(255)
for (let i = 0; i < W * H; i++) if (background[i] || screen[i]) alpha[i] = 0
const soft = new Uint8Array(alpha)
for (let y = 1; y < H - 1; y++) {
  for (let x = 1; x < W - 1; x++) {
    const i = y * W + x
    if (alpha[i] === 0) continue
    const n = alpha[i - 1] + alpha[i + 1] + alpha[i - W] + alpha[i + W]
    if (n < 4 * 255) soft[i] = Math.round((alpha[i] * 2 + n) / 6)
  }
}

// Cadre du moniteur et rectangle de l'écran
let mx0 = W, my0 = H, mx1 = 0, my1 = 0, sx0 = W, sy0 = H, sx1 = 0, sy1 = 0
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (!background[i]) {
      mx0 = Math.min(mx0, x); my0 = Math.min(my0, y); mx1 = Math.max(mx1, x); my1 = Math.max(my1, y)
    }
    if (screen[i]) {
      sx0 = Math.min(sx0, x); sy0 = Math.min(sy0, y); sx1 = Math.max(sx1, x); sy1 = Math.max(sy1, y)
    }
  }
}
const cw = mx1 - mx0 + 1
const ch = my1 - my0 + 1
const rgba = Buffer.alloc(cw * ch * 4)
const mask = Buffer.alloc(cw * ch * 4)
for (let y = 0; y < ch; y++) {
  for (let x = 0; x < cw; x++) {
    const i = (y + my0) * W + (x + mx0)
    const o = (y * cw + x) * 4
    rgba[o] = rgb[i * 3]
    rgba[o + 1] = rgb[i * 3 + 1]
    rgba[o + 2] = rgb[i * 3 + 2]
    rgba[o + 3] = soft[i]
    const v = screen[i] ? 255 : 0
    mask[o] = mask[o + 1] = mask[o + 2] = v
    mask[o + 3] = 255
  }
}
const writePng = (buffer, file) =>
  execFileSync(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${cw}x${ch}`, '-i', '-', '-frames:v', '1', file], { input: buffer })
writePng(rgba, path.join(outDir, 'moniteur.png'))
writePng(mask, path.join(outDir, 'ecran-masque.png'))
const meta = { width: cw, height: ch, screen: { x: sx0 - mx0, y: sy0 - my0, w: sx1 - sx0 + 1, h: sy1 - sy0 + 1 } }
fs.writeFileSync(path.join(outDir, 'moniteur.json'), JSON.stringify(meta, null, 1))
console.log(meta)
