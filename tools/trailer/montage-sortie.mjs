// OUTIL (hors jeu) : montage du trailer de SORTIE (PC + téléphone).
//
//   node tools/trailer/montage-sortie.mjs "C:/.../Trailer Backrooms/sortie"
//
// Quatre parties, rendues chacune à part (dossier « parties ») puis mises
// bout à bout :
//   1. PC : un moniteur vintage (photo découpée par prepare-moniteur.mjs)
//      posé dans la salle de départ du jeu. Il s'allume (clic, ligne, neige
//      grise qui grésille) et le menu du jeu apparaît ; la caméra s'approche
//      de l'écran ; courte neige (changement de chaîne) puis la cabine.
//   2. Téléphone : un iPhone en paysage (dessiné en HTML), le menu tactile.
//   3. Ensemble : le moniteur et le téléphone côte à côte, même scène.
//   4. Carton final.
// Effet « tube » sur l'image du jeu (lignes de balayage, bords sombres).
// Sons : ceux du jeu (journaux audio des captures, mixés par
// mix-trailer.mjs) et, pour l'allumage du moniteur, des sons fabriqués ici
// par ffmpeg (clic, mise sous tension, souffle de la neige, sifflement du
// tube). Niveau normalisé une seule fois, à la fin.
//
// Le dossier doit contenir (captures faites avec --keep) :
//   pc-menu.muet.mp4 / .audio.json       capture-ui.mjs ui/pc-menu.mjs
//   phone-menu.muet.mp4 / .audio.json    capture-ui.mjs ui/phone-menu.mjs
//   scene-pc.muet.mp4 / .audio.json      capture-trailer.mjs (?trailer&pov=a)
//   scene-phone.muet.mp4                 capture-trailer.mjs --mobile (&pov=b&touch)
//   decor/t000.50.jpg                    capture-trailer.mjs --stills 0.5 (&scene=decor)
//   photo/moniteur.png, moniteur.json    prepare-moniteur.mjs
// Résultat : trailer_backrooms_sortie.mp4 dans le dossier parent.
// CALQUES=1 : seulement les calques HTML (aperçu).
import { execFileSync, spawnSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import ff from 'ffmpeg-static'

const here = path.dirname(fileURLToPath(import.meta.url))
const dir = path.resolve(process.argv[2] ?? '.')
const out = path.join(path.dirname(dir), process.env.SORTIE ?? 'trailer_backrooms_sortie.mp4')
const layers = path.join(dir, 'calques')
const parts = path.join(dir, 'parties')
fs.mkdirSync(layers, { recursive: true })
fs.mkdirSync(parts, { recursive: true })

const FPS = 30
const W = 1920
const H = 1080
const marksOf = (clip) => JSON.parse(fs.readFileSync(path.join(dir, `${clip}.audio.json`), 'utf8')).marks ?? {}
const pcMarks = marksOf('pc-menu')
const phoneMarks = marksOf('phone-menu')

// --- Réglages du montage ---------------------------------------------------------
// Partie PC : écran éteint, allumage (neige), menu, neige brève, cabine
const PC = {
  off: 0.7, // écran éteint (le clic de l'interrupteur à la fin)
  snow: 1.25, // neige grise après la ligne d'allumage
  blend: 0.45, // fondu neige -> jeu
  menu: [0.3, pcMarks.cabine - 1.25], // morceau du menu (temps de la capture)
  channel: 0.22, // neige entre le menu et la cabine
  booth: [pcMarks.cabine + 0.7, pcMarks.cabine + 4.0],
  zoomFrom: 0.15, // après l'apparition du jeu : la caméra s'approche (s)
  zoomLength: 2.4,
  zoomMax: 1.5,
}
const PHONE = {
  menu: [0.3, phoneMarks.entree + 0.12],
  play: [phoneMarks.joystick - 0.2, phoneMarks.joystick + 2.9],
}
const SPLIT = [0.6, 7.6] // scène commune (temps des captures scene-*)
const CARD_LENGTH = 3.8
// Ambiance des néons du jeu : moins forte que dans le jeu (grésillement)
const MIX_GAIN = { 'light-crackle.wav': 0.16 }
const LABELS = {
  pc: '— sur pc —',
  phone: '— sur téléphone —',
  split: '— ensemble, dans la même partie —',
}
const CARD = {
  overline: '— disponible maintenant —',
  title: 'BACKROOMS',
  lines: ['Gratuit · PC & téléphone · Coop à 2'],
  link: 'bouyayoub.itch.io/backrooms',
}
// Photo du moniteur sous licence CC BY-SA 4.0 : crédit obligatoire
const CREDIT = 'Moniteur : photo Pratyeka, Wikimedia Commons, CC BY-SA 4.0'

// --- Géométrie ---------------------------------------------------------------------
const monitorMeta = JSON.parse(fs.readFileSync(path.join(dir, 'photo', 'moniteur.json'), 'utf8'))
// Partie PC : grande toile (×1,5) pour que l'approche de la caméra reste nette
const CANVAS = { w: 2880, h: 1620 }
const placeMonitor = (scale, x, y) => ({
  scale,
  x: Math.round(x),
  y: Math.round(y),
  w: Math.round(monitorMeta.width * scale),
  h: Math.round(monitorMeta.height * scale),
  screen: {
    x: Math.round(x + monitorMeta.screen.x * scale),
    y: Math.round(y + monitorMeta.screen.y * scale),
    w: Math.round((monitorMeta.screen.w * scale) / 2) * 2,
    h: Math.round((monitorMeta.screen.h * scale) / 2) * 2,
  },
})
const PC_BIG = (() => {
  const scale = 0.9
  return placeMonitor(scale, (CANVAS.w - monitorMeta.width * scale) / 2, (CANVAS.h - monitorMeta.height * scale) / 2 + 70)
})()
const PC_SMALL = placeMonitor(0.44, 96, 250)
const PHONE_SOLO = { x: 258, y: 216, w: 1404, h: 649 }
const PHONE_SPLIT = (() => {
  const s = PC_SMALL.screen
  return { x: 1196, y: Math.round(s.y + s.h / 2 - 148), w: 640, h: 296 }
})()

// --- Calques HTML -> PNG (Chrome sans affichage, fond transparent) ---------------
const FONT = 'ui-monospace, Consolas, monospace'
const GOLD = '#e8dfa8'
const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p))

function render(name, body, size = { w: W, h: H }) {
  const html = path.join(layers, `${name}.html`)
  const png = path.join(layers, `${name}.png`)
  fs.writeFileSync(
    html,
    `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:${size.w}px;height:${size.h}px;overflow:hidden;background:transparent;font-family:${FONT};color:${GOLD}}*{box-sizing:border-box}</style><body>${body}</body>`,
  )
  spawnSync(browser, ['--headless=new', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${size.w},${size.h}`, `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' })
  return png
}

const label = (text, x, y, w, size = 22) =>
  `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;text-align:center;font-size:${size}px;letter-spacing:0.32em;text-transform:uppercase;color:rgba(242,232,180,0.85);text-shadow:0 0 6px rgba(0,0,0,1),0 0 18px rgba(0,0,0,0.9)">${text}</div>`
const credit = () =>
  `<div style="position:absolute;right:22px;bottom:14px;font-size:13px;letter-spacing:0.04em;color:rgba(242,232,180,0.55);text-shadow:0 0 4px #000">${CREDIT}</div>`
// Ombre douce sous le moniteur (posé sur le sol de la salle)
const shadow = (m) =>
  `<div style="position:absolute;left:${m.x + m.w * 0.04}px;top:${m.y + m.h - m.h * 0.05}px;width:${m.w * 0.92}px;height:${m.h * 0.11}px;border-radius:50%;background:radial-gradient(closest-side, rgba(0,0,0,0.75), rgba(0,0,0,0))"></div>`

// Téléphone en paysage : coque arrondie, écran arrondi, îlot de la caméra
// à gauche (comme un iPhone récent tenu à l'horizontale)
function phone(r, pad, radius) {
  const outer = { x: r.x - pad, y: r.y - pad, w: r.w + 2 * pad, h: r.h + 2 * pad }
  const islandW = Math.round(r.h * 0.055)
  const islandH = Math.round(r.h * 0.19)
  const inner = radius - pad
  return `
  <svg style="position:absolute;left:0;top:0" width="${W}" height="${H}">
    <defs><linearGradient id="edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5a5a5a"/><stop offset="0.5" stop-color="#1c1c1c"/><stop offset="1" stop-color="#4a4a4a"/></linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="26" stdDeviation="30" flood-color="#000" flood-opacity="0.85"/></filter></defs>
    <path filter="url(#shadow)" fill-rule="evenodd" fill="#0a0a0a" stroke="url(#edge)" stroke-width="3"
      d="M${outer.x + radius},${outer.y} h${outer.w - 2 * radius} a${radius},${radius} 0 0 1 ${radius},${radius} v${outer.h - 2 * radius} a${radius},${radius} 0 0 1 -${radius},${radius} h-${outer.w - 2 * radius} a${radius},${radius} 0 0 1 -${radius},-${radius} v-${outer.h - 2 * radius} a${radius},${radius} 0 0 1 ${radius},-${radius} z
         M${r.x + inner},${r.y} h${r.w - 2 * inner} a${inner},${inner} 0 0 1 ${inner},${inner} v${r.h - 2 * inner} a${inner},${inner} 0 0 1 -${inner},${inner} h-${r.w - 2 * inner} a${inner},${inner} 0 0 1 -${inner},-${inner} v-${r.h - 2 * inner} a${inner},${inner} 0 0 1 ${inner},-${inner} z"/>
    <rect x="${r.x + Math.round(r.h * 0.035)}" y="${r.y + r.h / 2 - islandH / 2}" width="${islandW}" height="${islandH}" rx="${islandW / 2}" fill="#000"/>
    <rect x="${outer.x + outer.w * 0.22}" y="${outer.y - 4}" width="${outer.w * 0.07}" height="5" rx="2" fill="#2a2a2a"/>
    <rect x="${outer.x + outer.w * 0.32}" y="${outer.y - 4}" width="${outer.w * 0.07}" height="5" rx="2" fill="#2a2a2a"/>
  </svg>`
}

console.log('calques…')
const L = {
  pcShadow: render('pc-ombre', shadow(PC_BIG), CANVAS),
  pcText: render('pc-textes', label(LABELS.pc, 0, 30, W) + credit()),
  phone: render('phone-cadre', phone(PHONE_SOLO, 26, 96) + label(LABELS.phone, 0, 112, W)),
  split: render(
    'split-cadre',
    shadow(PC_SMALL) +
      phone(PHONE_SPLIT, 14, 50) +
      label(LABELS.split, 0, 96, W) +
      label('PC', PC_SMALL.x, 965, PC_SMALL.w, 20) +
      label('Téléphone', PHONE_SPLIT.x, 965, PHONE_SPLIT.w, 20) +
      credit(),
  ),
  card: render(
    'carton',
    `<div style="position:absolute;inset:0;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;text-align:center">
      <p style="margin:0;font-size:28px;letter-spacing:0.4em;color:rgba(232,223,168,0.55);text-transform:uppercase">${CARD.overline}</p>
      <h1 style="margin:0;font-size:128px;font-weight:700;letter-spacing:0.16em;text-shadow:0 0 40px rgba(242,230,173,0.3)">${CARD.title}</h1>
      ${CARD.lines.map((l) => `<p style="margin:0;font-size:32px;letter-spacing:0.12em;color:rgba(232,223,168,0.85)">${l}</p>`).join('')}
      <p style="margin:18px 0 0;padding:14px 30px;border:1px solid rgba(232,223,168,0.55);background:rgba(232,223,168,0.08);font-size:34px;letter-spacing:0.08em;color:#fff3b0">${CARD.link}</p>
    </div>${credit()}`,
  ),
}
if (process.env.CALQUES) process.exit(0)

// --- Outils ffmpeg -----------------------------------------------------------------
const run = (args) => execFileSync(ff, ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
const f3 = (n) => n.toFixed(3)
const DECOR = path.join(dir, 'decor', 't000.50.jpg')
const MONITOR = path.join(dir, 'photo', 'moniteur.png')
// Néons : quelques baisses de lumière brèves, de temps en temps
const FLICKER = '-0.10*(between(mod(t,6.7),4.20,4.26)+between(mod(t,6.7),4.33,4.37)+between(mod(t,9.1),7.5,7.54))'
// Décor du fond : la salle de départ, floue (profondeur), assombrie au bord
const decor = (w, h, blur) =>
  `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},gblur=sigma=${blur},eq=brightness='${FLICKER}':saturation=1.05:eval=frame,vignette=PI/4.2`
// Effet tube : lignes de balayage, léger halo, bords assombris
let crtCount = 0
const crt = (w, h) => {
  const n = crtCount++
  return `scale=${w}:${h}:flags=lanczos,format=gbrp,split[c${n}a][c${n}b];[c${n}b]gblur=sigma=6[c${n}g];[c${n}a][c${n}g]blend=all_mode=screen:all_opacity=0.18,format=yuv420p,drawgrid=w=iw:h=4:t=1:c=black@0.28,vignette=PI/3.6,eq=saturation=1.08`
}
// Neige grise du tube (bruit en noir et blanc qui roule) ; powerOn : elle
// apparaît en ligne lumineuse qui s'ouvre de haut en bas
const snow = (w, h, d, powerOn) => {
  const open = powerOn ? '*lte(abs(Y-H/2),H/2*min(1,T/0.22))+255*lte(abs(Y-H/2),1)*lt(T,0.1)' : ''
  return `nullsrc=s=${Math.round(w / 4)}x${Math.round(h / 4)}:r=${FPS}:d=${f3(d)},geq=lum='min(255,(random(1)*200+25)*(0.82+0.18*sin(Y*0.35+T*40))${open})':cb=128:cr=128,scale=${w}:${h}:flags=neighbor,setsar=1,format=yuv420p`
}

// Sons de l'allumage (fabriqués) : clic, mise sous tension, souffle, sifflement
const synth = (name, expr, d) => {
  const file = path.join(parts, `${name}.wav`)
  run(['-f', 'lavfi', '-i', `aevalsrc=${expr}:s=48000:d=${f3(d)}`, '-ac', '2', file])
  return file
}

// Bandes-son des captures (sans normalisation)
console.log('sons des captures…')
const wav = {}
for (const clip of ['pc-menu', 'phone-menu', 'scene-pc']) {
  wav[clip] = path.join(parts, `${clip}.wav`)
  execFileSync(process.execPath, [path.join(here, 'mix-trailer.mjs'), path.join(dir, `${clip}.audio.json`), wav[clip], '--brut'], {
    stdio: 'ignore',
    env: { ...process.env, MIX_GAIN: JSON.stringify(MIX_GAIN) },
  })
}

// --- 1. PC --------------------------------------------------------------------------
console.log('partie PC…')
const pc = (() => {
  const S = PC_BIG.screen
  const menuLen = PC.menu[1] - PC.menu[0]
  const boothLen = PC.booth[1] - PC.booth[0]
  const gameAt = PC.off + PC.snow // le jeu commence à apparaître
  const boothAt = gameAt + menuLen + PC.channel
  const total = boothAt + boothLen
  // Approche de la caméra : z de 1 à zoomMax, en douceur (smoothstep)
  const z0 = gameAt + PC.zoomFrom
  const u = `clip((it-${f3(z0)})/${PC.zoomLength},0,1)`
  const zoom = `(1+${PC.zoomMax - 1}*${u}*${u}*(3-2*${u}))`
  // Centre visé : du centre de la toile au centre de l'écran
  const p = `((${zoom}-1)/${PC.zoomMax - 1})`
  const cx = `(${CANVAS.w / 2}+(${S.x + S.w / 2 - CANVAS.w / 2})*${p})`
  const cy = `(${CANVAS.h / 2}+(${S.y + S.h / 2 - CANVAS.h / 2})*${p})`
  const filter = [
    // Écran : éteint, neige d'allumage, fondu vers le menu, neige brève, cabine
    `color=c=0x0b0d0b:s=${S.w}x${S.h}:r=${FPS}:d=${f3(PC.off)},setsar=1,format=yuv420p[off]`,
    `${snow(S.w, S.h, PC.snow + PC.blend, true)}[snow]`,
    `[off][snow]concat=n=2:v=1:a=0,settb=1/${FPS},fps=${FPS}[warm]`,
    `[1:v]trim=${f3(PC.menu[0])}:${f3(PC.menu[1])},setpts=PTS-STARTPTS,fps=${FPS},scale=${S.w}:${S.h}:flags=lanczos,setsar=1,format=yuv420p,settb=1/${FPS}[menu]`,
    `[warm][menu]xfade=transition=fade:duration=${PC.blend}:offset=${f3(gameAt)}[on]`,
    `${snow(S.w, S.h, PC.channel, false)}[chan]`,
    `[1:v]trim=${f3(PC.booth[0])}:${f3(PC.booth[1])},setpts=PTS-STARTPTS,fps=${FPS},scale=${S.w}:${S.h}:flags=lanczos,setsar=1,format=yuv420p[booth]`,
    `[on][chan][booth]concat=n=3:v=1:a=0,${crt(S.w, S.h)}[screen]`,
    // Toile : décor, écran, ombre, moniteur
    `[0:v]${decor(CANVAS.w, CANVAS.h, 5)},trim=0:${f3(total)},setpts=PTS-STARTPTS[bg]`,
    `[bg][screen]overlay=${S.x}:${S.y}[a]`,
    `[a][2:v]overlay=0:0[b]`,
    `[3:v]scale=${PC_BIG.w}:${PC_BIG.h}[mon]`,
    `[b][mon]overlay=${PC_BIG.x}:${PC_BIG.y}[c]`,
    // Caméra qui s'approche : mise à l'échelle et recadrage, image par image
    `[c]zoompan=z='${zoom}':x='clip(${cx}-iw/zoom/2,0,iw-iw/zoom)':y='clip(${cy}-ih/zoom/2,0,ih-ih/zoom)':d=1:s=${W}x${H}:fps=${FPS}[d]`,
    `[d][4:v]overlay=0:0,format=yuv420p,trim=0:${f3(total)}[v]`,
  ].join(';')
  const video = path.join(parts, '1-pc.mp4')
  run([
    '-loop', '1', '-framerate', String(FPS), '-i', DECOR,
    '-i', path.join(dir, 'pc-menu.muet.mp4'),
    '-loop', '1', '-framerate', String(FPS), '-i', L.pcShadow,
    '-loop', '1', '-framerate', String(FPS), '-i', MONITOR,
    '-loop', '1', '-framerate', String(FPS), '-i', L.pcText,
    '-filter_complex', filter, '-map', '[v]', '-t', f3(total), '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', video,
  ])
  // Son : clic, mise sous tension (grave qui monte et retombe), souffle de
  // la neige, bref sifflement aigu du tube ; puis le jeu
  const click = synth('clic', `'0.9*(random(0)*2-1)*exp(-t*380)+0.8*sin(2*PI*85*t)*exp(-t*28)'`, 0.35)
  const thump = synth('allumage', `'(0.75*sin(2*PI*52*t)+0.3*sin(2*PI*104*t))*(1-exp(-t*35))*exp(-t*2.6)+0.25*(random(0)*2-1)*exp(-t*9)'`, 1.6)
  const hiss = synth('neige', `'0.5*(random(0)*2-1)'`, PC.snow + PC.blend)
  const chan = synth('neige-courte', `'0.45*(random(0)*2-1)'`, PC.channel)
  const whine = synth('sifflement', `'0.012*sin(2*PI*15700*t)*exp(-t*3.5)'`, 1.0)
  const audio = path.join(parts, '1-pc.wav')
  const ms = (s) => Math.round(s * 1000)
  run([
    '-i', click, '-i', thump, '-i', hiss, '-i', chan, '-i', whine, '-i', wav['pc-menu'],
    '-filter_complex',
    [
      `[0:a]adelay=${ms(PC.off - 0.06)}:all=1[a0]`,
      `[1:a]adelay=${ms(PC.off)}:all=1[a1]`,
      `[2:a]highpass=f=400,lowpass=f=7000,afade=in:d=0.12,afade=out:st=${f3(PC.snow - 0.05)}:d=${f3(PC.blend + 0.05)},adelay=${ms(PC.off)}:all=1[a2]`,
      `[3:a]highpass=f=400,lowpass=f=7000,afade=in:d=0.03,afade=out:st=${f3(PC.channel - 0.06)}:d=0.06,adelay=${ms(boothAt - PC.channel)}:all=1[a3]`,
      `[4:a]afade=in:d=0.05,afade=out:st=0.7:d=0.3,adelay=${ms(PC.off)}:all=1[a4]`,
      `[5:a]asplit=2[g1][g2]`,
      `[g1]atrim=${f3(PC.menu[0])}:${f3(PC.menu[1])},asetpts=PTS-STARTPTS,afade=in:d=${PC.blend},afade=out:st=${f3(menuLen - 0.04)}:d=0.04,adelay=${ms(gameAt)}:all=1[a5]`,
      `[g2]atrim=${f3(PC.booth[0])}:${f3(PC.booth[1])},asetpts=PTS-STARTPTS,afade=in:d=0.04,afade=out:st=${f3(boothLen - 0.04)}:d=0.04,adelay=${ms(boothAt)}:all=1[a6]`,
      `[a0][a1][a2][a3][a4][a5][a6]amix=inputs=7:normalize=0,apad,atrim=0:${f3(total)}[a]`,
    ].join(';'),
    '-map', '[a]', '-ar', '48000', '-ac', '2', audio,
  ])
  return { video, audio, length: total }
})()

// --- 2. Téléphone ---------------------------------------------------------------------
console.log('partie téléphone…')
const phonePart = (() => {
  const r = PHONE_SOLO
  const menuLen = PHONE.menu[1] - PHONE.menu[0]
  const playLen = PHONE.play[1] - PHONE.play[0]
  const total = menuLen + playLen
  const piece = (input, from, to, tag) =>
    `${input}trim=${f3(from)}:${f3(to)},setpts=PTS-STARTPTS,fps=${FPS},scale=${r.w}:${r.h}:flags=lanczos,setsar=1,format=yuv420p,fade=in:d=0.12,fade=out:st=${f3(to - from - 0.12)}:d=0.12[${tag}]`
  const filter = [
    `[1:v]split=2[v1][v2]`,
    piece('[v1]', PHONE.menu[0], PHONE.menu[1], 'm'),
    piece('[v2]', PHONE.play[0], PHONE.play[1], 'p'),
    `[m][p]concat=n=2:v=1:a=0[screen]`,
    `[0:v]${decor(W, H, 4)},trim=0:${f3(total)},setpts=PTS-STARTPTS[bg]`,
    `[bg][screen]overlay=${r.x}:${r.y}[a]`,
    `[a][2:v]overlay=0:0,format=yuv420p,trim=0:${f3(total)}[v]`,
  ].join(';')
  const video = path.join(parts, '2-phone.mp4')
  run([
    '-loop', '1', '-framerate', String(FPS), '-i', DECOR,
    '-i', path.join(dir, 'phone-menu.muet.mp4'),
    '-loop', '1', '-framerate', String(FPS), '-i', L.phone,
    '-filter_complex', filter, '-map', '[v]', '-t', f3(total), '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', video,
  ])
  const audio = path.join(parts, '2-phone.wav')
  run([
    '-i', wav['phone-menu'],
    '-filter_complex',
    [
      `[0:a]asplit=2[s1][s2]`,
      `[s1]atrim=${f3(PHONE.menu[0])}:${f3(PHONE.menu[1])},asetpts=PTS-STARTPTS,afade=in:d=0.04,afade=out:st=${f3(menuLen - 0.04)}:d=0.04[m]`,
      `[s2]atrim=${f3(PHONE.play[0])}:${f3(PHONE.play[1])},asetpts=PTS-STARTPTS,afade=in:d=0.04,afade=out:st=${f3(playLen - 0.04)}:d=0.04[p]`,
      `[m][p]concat=n=2:v=0:a=1[a]`,
    ].join(';'),
    '-map', '[a]', '-ar', '48000', '-ac', '2', audio,
  ])
  return { video, audio, length: total }
})()

// --- 3. Ensemble ----------------------------------------------------------------------
console.log('partie commune…')
const split = (() => {
  const [from, to] = SPLIT
  const d = to - from
  const S = PC_SMALL.screen
  const P = PHONE_SPLIT
  const filter = [
    `[1:v]trim=${f3(from)}:${f3(to)},setpts=PTS-STARTPTS,fps=${FPS},${crt(S.w, S.h)},fade=in:d=0.12,fade=out:st=${f3(d - 0.12)}:d=0.12[pc]`,
    `[2:v]trim=${f3(from)}:${f3(to)},setpts=PTS-STARTPTS,fps=${FPS},scale=${P.w}:${P.h}:flags=lanczos,format=yuv420p,fade=in:d=0.12,fade=out:st=${f3(d - 0.12)}:d=0.12[ph]`,
    `[0:v]${decor(W, H, 4)},trim=0:${f3(d)},setpts=PTS-STARTPTS[bg]`,
    `[bg][pc]overlay=${S.x}:${S.y}[a]`,
    `[a][ph]overlay=${P.x}:${P.y}[b]`,
    `[b][3:v]overlay=0:0[c]`,
    `[4:v]scale=${PC_SMALL.w}:${PC_SMALL.h}[mon]`,
    `[c][mon]overlay=${PC_SMALL.x}:${PC_SMALL.y},format=yuv420p,trim=0:${f3(d)}[v]`,
  ].join(';')
  const video = path.join(parts, '3-ensemble.mp4')
  run([
    '-loop', '1', '-framerate', String(FPS), '-i', DECOR,
    '-i', path.join(dir, 'scene-pc.muet.mp4'),
    '-i', path.join(dir, 'scene-phone.muet.mp4'),
    '-loop', '1', '-framerate', String(FPS), '-i', L.split,
    '-loop', '1', '-framerate', String(FPS), '-i', MONITOR,
    '-filter_complex', filter, '-map', '[v]', '-t', f3(d), '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', video,
  ])
  const audio = path.join(parts, '3-ensemble.wav')
  run(['-i', wav['scene-pc'], '-af', `atrim=${f3(from)}:${f3(to)},asetpts=PTS-STARTPTS,afade=in:d=0.04,afade=out:st=${f3(d - 0.04)}:d=0.04`, '-ar', '48000', '-ac', '2', audio])
  return { video, audio, length: d }
})()

// --- 4. Carton ------------------------------------------------------------------------
console.log('carton…')
const card = (() => {
  const d = CARD_LENGTH
  const video = path.join(parts, '4-carton.mp4')
  run([
    '-loop', '1', '-framerate', String(FPS), '-i', L.card,
    '-vf', `format=yuv420p,fade=in:d=0.5,fade=out:st=${f3(d - 0.6)}:d=0.6`,
    '-t', f3(d), '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', video,
  ])
  const audio = path.join(parts, '4-carton.wav')
  run(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', f3(d), audio])
  return { video, audio, length: d }
})()

// --- Assemblage -------------------------------------------------------------------------
console.log('assemblage…')
const all = [pc, phonePart, split, card]
const total = all.reduce((s, p) => s + p.length, 0)
run([
  ...all.flatMap((p) => ['-i', p.video]),
  ...all.flatMap((p) => ['-i', p.audio]),
  '-filter_complex',
  [
    `${all.map((_, i) => `[${i}:v]`).join('')}concat=n=${all.length}:v=1:a=0,noise=alls=3:allf=t[v]`,
    `${all.map((_, i) => `[${all.length + i}:a]`).join('')}concat=n=${all.length}:v=0:a=1,acompressor=threshold=-30dB:ratio=4:attack=3:release=150:makeup=8,loudnorm=I=-16:TP=-1.5:LRA=9,alimiter=limit=0.7:level=false,afade=out:st=${f3(total - 1.4)}:d=1.4[a]`,
  ].join(';'),
  '-map', '[v]', '-map', '[a]', '-t', f3(total),
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-maxrate', '12M', '-bufsize', '24M', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart',
  out,
])
console.log(`trailer (${total.toFixed(2)} s) :`, out)
