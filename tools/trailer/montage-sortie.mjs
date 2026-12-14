// OUTIL (hors jeu) : montage du trailer de SORTIE (PC + téléphone).
//
//   node tools/trailer/montage-sortie.mjs "C:/.../Trailer Backrooms/sortie"
//
// Un seul plan, sur l'image d'un bureau des Backrooms (PC vintage et
// téléphone, écrans verts rendus transparents par prepare-bureau.mjs) :
//   1. Plan large, le PC s'allume (clic, ligne, neige grise qui grésille),
//      le menu du jeu apparaît, la caméra s'approche du moniteur ; courte
//      neige (changement de chaîne) puis la cabine qui affiche le code.
//   2. La caméra glisse vers le téléphone : il s'allume, rejoint la partie
//      avec le code et le joueur avance (le moniteur garde le code affiché).
//   3. La caméra recule : les deux écrans, la même scène, en même temps.
//   4. Carton final (rendu à part, mis bout à bout).
// Effet « tube » sur l'écran du moniteur. Sons : ceux du jeu (journaux
// audio des captures, mixés par mix-trailer.mjs) et, pour l'allumage du PC,
// des sons fabriqués ici par ffmpeg. Niveau normalisé une fois, à la fin.
//
// Le dossier doit contenir (captures faites avec --keep) :
//   pc-menu.muet.mp4 / .audio.json       capture-ui.mjs ui/pc-menu.mjs
//   phone-menu.muet.mp4 / .audio.json    capture-ui.mjs ui/phone-menu.mjs
//   scene-pc.muet.mp4 / .audio.json      capture-trailer.mjs (?trailer&pov=a)
//   scene-phone.muet.mp4                 capture-trailer.mjs --mobile (&pov=b&touch)
//   photo/bureau.png, bureau.json        prepare-bureau.mjs
// Résultat : trailer_backrooms_sortie.mp4 dans le dossier parent (ou le
// nom donné par la variable SORTIE). CALQUES=1 : seulement les calques.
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
  off: 0.9, // écran éteint (le clic de l'interrupteur à la fin)
  snow: 1.25, // neige grise après la ligne d'allumage
  blend: 0.45, // fondu neige -> jeu
  menu: [0.3, pcMarks.cabine - 1.25], // morceau du menu (temps de la capture)
  channel: 0.22, // neige entre le menu et la cabine
  booth: [pcMarks.cabine + 0.7, pcMarks.cabine + 4.0],
}
const PHONE = {
  menu: [0.3, phoneMarks.entree + 0.12],
  play: [phoneMarks.joystick - 0.2, phoneMarks.joystick + 2.9],
  wake: 0.25, // l'écran du téléphone s'allume (fondu depuis le noir)
}
const SPLIT = [0.6, 7.6] // scène commune (temps des captures scene-*)
const CARD_LENGTH = 3.8
// Ambiance des néons du jeu : moins forte que dans le jeu (grésillement)
const MIX_GAIN = { 'light-crackle.wav': 0.16 }
// Caméra (coordonnées de l'image du bureau ; zoom 1 = image entière)
const SHOTS = {
  wide: { z: 1.0, x: 1344, y: 756 },
  wideEnd: { z: 1.08, x: 1344, y: 740 },
  monitor: { z: 2.3, x: 1344, y: 595 },
  phone: { z: 3.4, x: 1940, y: 1050 },
  both: { z: 1.5, x: 1570, y: 715 },
  bothEnd: { z: 1.58, x: 1570, y: 715 },
}
const MOVES = { toMonitor: 2.4, toPhone: 1.0, toBoth: 0.9 }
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

// --- Calques HTML -> PNG (Chrome sans affichage, fond transparent) ---------------
const FONT = 'ui-monospace, Consolas, monospace'
const GOLD = '#e8dfa8'
const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p))

function render(name, body) {
  const html = path.join(layers, `${name}.html`)
  const png = path.join(layers, `${name}.png`)
  fs.writeFileSync(
    html,
    `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:transparent;font-family:${FONT};color:${GOLD}}*{box-sizing:border-box}</style><body>${body}</body>`,
  )
  spawnSync(browser, ['--headless=new', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${W},${H}`, `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' })
  return png
}

const label = (text) =>
  `<div style="position:absolute;left:0;top:34px;width:${W}px;text-align:center;font-size:24px;letter-spacing:0.32em;text-transform:uppercase;color:rgba(255,246,200,0.92);text-shadow:0 0 6px rgba(0,0,0,1),0 0 22px rgba(0,0,0,0.95),0 0 40px rgba(0,0,0,0.8)">${text}</div>`

console.log('calques…')
const L = {
  pc: render('label-pc', label(LABELS.pc)),
  phone: render('label-phone', label(LABELS.phone)),
  split: render('label-split', label(LABELS.split)),
  card: render(
    'carton',
    `<div style="position:absolute;inset:0;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;text-align:center">
      <p style="margin:0;font-size:28px;letter-spacing:0.4em;color:rgba(232,223,168,0.55);text-transform:uppercase">${CARD.overline}</p>
      <h1 style="margin:0;font-size:128px;font-weight:700;letter-spacing:0.16em;text-shadow:0 0 40px rgba(242,230,173,0.3)">${CARD.title}</h1>
      ${CARD.lines.map((l) => `<p style="margin:0;font-size:32px;letter-spacing:0.12em;color:rgba(232,223,168,0.85)">${l}</p>`).join('')}
      <p style="margin:18px 0 0;padding:14px 30px;border:1px solid rgba(232,223,168,0.55);background:rgba(232,223,168,0.08);font-size:34px;letter-spacing:0.08em;color:#fff3b0">${CARD.link}</p>
    </div>`,
  ),
}
if (process.env.CALQUES) process.exit(0)

// --- Outils ffmpeg -----------------------------------------------------------------
const run = (args) => execFileSync(ff, ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
const f3 = (n) => n.toFixed(3)
const ms = (s) => Math.round(s * 1000)
const even = (n) => Math.round(n / 2) * 2

// Décor : image ×K (pour que l'approche de la caméra reste nette)
const desk = JSON.parse(fs.readFileSync(path.join(dir, 'photo', 'bureau.json'), 'utf8'))
const K = 2
const CW = desk.width * K
const CH = desk.height * K
const MARGIN = 8 // l'image du jeu déborde un peu sous le bord de l'écran
const rect = (r) => ({
  x: (r.x - MARGIN) * K,
  y: (r.y - MARGIN) * K,
  w: even((r.w + 2 * MARGIN) * K),
  h: even((r.h + 2 * MARGIN) * K),
})
const MON = rect(desk.monitor)
const PHO = rect(desk.phone)
// Écran du téléphone : incliné dans l'image ; sa vraie taille (avant
// rotation) se déduit de son rectangle et de l'angle
const PHONE_SCREEN = (() => {
  const t = desk.phone.tilt
  const c = Math.cos(t)
  const s = Math.sin(t)
  const det = c * c - s * s
  return { w: even((PHO.w * c - PHO.h * s) / det), h: even((PHO.h * c - PHO.w * s) / det), tilt: t }
})()
const DESK = path.join(parts, 'bureau-x2.png')
run(['-i', path.join(dir, 'photo', 'bureau.png'), '-vf', `scale=${CW}:${CH}:flags=lanczos`, DESK])

// Néons : quelques baisses de lumière brèves, de temps en temps
const FLICKER = '-0.08*(between(mod(t,6.7),4.20,4.26)+between(mod(t,6.7),4.33,4.37)+between(mod(t,9.1),7.5,7.54))'
// Effet tube : lignes de balayage, léger halo, bords assombris
const crt = (tag) =>
  `format=gbrp,split[${tag}a][${tag}b];[${tag}b]gblur=sigma=6[${tag}g];[${tag}a][${tag}g]blend=all_mode=screen:all_opacity=0.18,format=yuv420p,drawgrid=w=iw:h=${4 * K}:t=${K}:c=black@0.28,vignette=PI/3.6,eq=saturation=1.08`
// Neige grise du tube ; powerOn : elle apparaît en ligne lumineuse qui
// s'ouvre de haut en bas
const snow = (w, h, d, powerOn) => {
  const open = powerOn ? '*lte(abs(Y-H/2),H/2*min(1,T/0.22))+255*lte(abs(Y-H/2),1)*lt(T,0.1)' : ''
  return `nullsrc=s=${Math.round(w / 4)}x${Math.round(h / 4)}:r=${FPS}:d=${f3(d)},geq=lum='min(255,(random(1)*200+25)*(0.82+0.18*sin(Y*0.35+T*40))${open})':cb=128:cr=128,scale=${w}:${h}:flags=neighbor,setsar=1,format=yuv420p,settb=1/${FPS}`
}
const still = (color, w, h, d) => `color=c=${color}:s=${w}x${h}:r=${FPS}:d=${f3(d)},setsar=1,format=yuv420p,settb=1/${FPS}`
const clip = (input, from, to, w, h) =>
  `${input}trim=${f3(from)}:${f3(to)},setpts=PTS-STARTPTS,fps=${FPS},scale=${w}:${h}:flags=lanczos,setsar=1,format=yuv420p,settb=1/${FPS}`

// Sons fabriqués (allumage du PC)
const synth = (name, expr, d) => {
  const file = path.join(parts, `${name}.wav`)
  run(['-f', 'lavfi', '-i', `aevalsrc=${expr}:s=48000:d=${f3(d)}`, '-ac', '2', file])
  return file
}

// Bandes-son des captures (sans normalisation)
console.log('sons des captures…')
const wav = {}
for (const c of ['pc-menu', 'phone-menu', 'scene-pc']) {
  wav[c] = path.join(parts, `${c}.wav`)
  execFileSync(process.execPath, [path.join(here, 'mix-trailer.mjs'), path.join(dir, `${c}.audio.json`), wav[c], '--brut'], {
    stdio: 'ignore',
    env: { ...process.env, MIX_GAIN: JSON.stringify(MIX_GAIN) },
  })
}

// --- Le plan ---------------------------------------------------------------------------
const menuLen = PC.menu[1] - PC.menu[0]
const boothLen = PC.booth[1] - PC.booth[0]
const gameAt = PC.off + PC.snow // le menu commence à apparaître
const boothAt = gameAt + menuLen + PC.channel
const pcLen = boothAt + boothLen
const phoneMenuLen = PHONE.menu[1] - PHONE.menu[0]
const phonePlayLen = PHONE.play[1] - PHONE.play[0]
const phoneLen = phoneMenuLen + phonePlayLen
const splitLen = SPLIT[1] - SPLIT[0]
const total = pcLen + phoneLen + splitLen

// Caméra : images clés, passage de l'une à l'autre en douceur (smoothstep)
const KEYS = [
  [0, SHOTS.wide],
  [gameAt + 0.15, SHOTS.wideEnd],
  [gameAt + 0.15 + MOVES.toMonitor, SHOTS.monitor],
  [pcLen - 0.15, SHOTS.monitor],
  [pcLen - 0.15 + MOVES.toPhone, SHOTS.phone],
  [pcLen + phoneLen - 0.2, SHOTS.phone],
  [pcLen + phoneLen - 0.2 + MOVES.toBoth, SHOTS.both],
  [total, SHOTS.bothEnd],
]
const curve = (prop, scale) => {
  let e = `${KEYS[0][1][prop] * scale}`
  for (let i = 0; i + 1 < KEYS.length; i++) {
    const [t0, a] = KEYS[i]
    const [t1, b] = KEYS[i + 1]
    const d = (b[prop] - a[prop]) * scale
    if (Math.abs(d) < 1e-9) continue
    const u = `clip((it-${f3(t0)})/${f3(t1 - t0)},0,1)`
    e += `+${d.toFixed(4)}*${u}*${u}*(3-2*${u})`
  }
  return e
}

console.log('plan principal…')
const main = (() => {
  const M = MON
  const P = PHONE_SCREEN
  const filter = [
    // Moniteur : éteint, neige d'allumage, fondu vers le menu, neige brève,
    // cabine (gardée affichée pendant le téléphone), puis la scène commune
    `${still('0x0b0d0b', M.w, M.h, PC.off)}[off]`,
    `${snow(M.w, M.h, PC.snow + PC.blend, true)}[snow]`,
    `[off][snow]concat=n=2:v=1:a=0,settb=1/${FPS}[warm]`,
    `[1:v]split=2[pm1][pm2]`,
    `${clip('[pm1]', PC.menu[0], PC.menu[1], M.w, M.h)}[menu]`,
    `[warm][menu]xfade=transition=fade:duration=${PC.blend}:offset=${f3(gameAt)}[on]`,
    `${snow(M.w, M.h, PC.channel, false)}[chan]`,
    `${clip('[pm2]', PC.booth[0], PC.booth[1], M.w, M.h)},tpad=stop_mode=clone:stop_duration=${f3(phoneLen)}[booth]`,
    `${clip('[3:v]', SPLIT[0], SPLIT[1], M.w, M.h)}[spc]`,
    `[on][chan][booth][spc]concat=n=4:v=1:a=0,${crt('m')}[mon]`,
    // Téléphone : noir, menu (l'écran s'allume), jeu, scène commune ;
    // tourné comme dans l'image
    `[2:v]split=2[ph1][ph2]`,
    `${still('0x050505', P.w, P.h, pcLen)}[pblack]`,
    `${clip('[ph1]', PHONE.menu[0], PHONE.menu[1], P.w, P.h)},fade=in:d=${PHONE.wake},fade=out:st=${f3(phoneMenuLen - 0.12)}:d=0.12[pmenu]`,
    `${clip('[ph2]', PHONE.play[0], PHONE.play[1], P.w, P.h)},fade=in:d=0.12[pplay]`,
    `${clip('[4:v]', SPLIT[0], SPLIT[1], P.w, P.h)}[sph]`,
    `[pblack][pmenu][pplay][sph]concat=n=4:v=1:a=0,format=rgba,rotate=a=${P.tilt.toFixed(5)}:ow=${PHO.w}:oh=${PHO.h}:c=black@1,format=yuv420p[pho]`,
    // Toile : écrans, puis le bureau par-dessus (écrans transparents)
    `color=c=black:s=${CW}x${CH}:r=${FPS}:d=${f3(total)},format=yuv420p[base]`,
    `[base][mon]overlay=${M.x}:${M.y}:eof_action=pass[b1]`,
    `[b1][pho]overlay=${PHO.x}:${PHO.y}:eof_action=pass[b2]`,
    `[b2][0:v]overlay=0:0[b3]`,
    // Caméra
    `[b3]zoompan=z='${curve('z', 1)}':x='clip(${curve('x', K)}-iw/zoom/2,0,iw-iw/zoom)':y='clip(${curve('y', K)}-ih/zoom/2,0,ih-ih/zoom)':d=1:s=${W}x${H}:fps=${FPS},eq=brightness='${FLICKER}':eval=frame,vignette=PI/4.6[cam]`,
    // Titres de chaque partie
    `[5:v]format=rgba,fade=in:st=0.4:d=0.5:alpha=1,fade=out:st=${f3(pcLen - 0.6)}:d=0.4:alpha=1[l1]`,
    `[6:v]format=rgba,fade=in:st=${f3(pcLen + 0.6)}:d=0.5:alpha=1,fade=out:st=${f3(pcLen + phoneLen - 0.6)}:d=0.4:alpha=1[l2]`,
    `[7:v]format=rgba,fade=in:st=${f3(pcLen + phoneLen + 0.6)}:d=0.5:alpha=1,fade=out:st=${f3(total - 0.7)}:d=0.4:alpha=1[l3]`,
    `[cam][l1]overlay=0:0:enable='lt(t,${f3(pcLen)})'[c1]`,
    `[c1][l2]overlay=0:0:enable='between(t,${f3(pcLen)},${f3(pcLen + phoneLen)})'[c2]`,
    `[c2][l3]overlay=0:0:enable='gte(t,${f3(pcLen + phoneLen)})',fade=out:st=${f3(total - 0.5)}:d=0.5,format=yuv420p,trim=0:${f3(total)}[v]`,
  ].join(';')
  const video = path.join(parts, 'plan.mp4')
  const loop = (file) => ['-loop', '1', '-framerate', String(FPS), '-t', f3(total), '-i', file]
  run([
    ...loop(DESK),
    '-i', path.join(dir, 'pc-menu.muet.mp4'),
    '-i', path.join(dir, 'phone-menu.muet.mp4'),
    '-i', path.join(dir, 'scene-pc.muet.mp4'),
    '-i', path.join(dir, 'scene-phone.muet.mp4'),
    ...loop(L.pc),
    ...loop(L.phone),
    ...loop(L.split),
    '-filter_complex', filter, '-map', '[v]', '-t', f3(total), '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', video,
  ])

  // Son : clic, mise sous tension (grave qui monte et retombe), souffle de
  // la neige, bref sifflement aigu du tube ; menu et cabine du PC ;
  // téléphone ; scène commune (sons du PC)
  const click = synth('clic', `'0.9*(random(0)*2-1)*exp(-t*380)+0.8*sin(2*PI*85*t)*exp(-t*28)'`, 0.35)
  const thump = synth('allumage', `'(0.75*sin(2*PI*52*t)+0.3*sin(2*PI*104*t))*(1-exp(-t*35))*exp(-t*2.6)+0.25*(random(0)*2-1)*exp(-t*9)'`, 1.6)
  const hiss = synth('neige', `'0.5*(random(0)*2-1)'`, PC.snow + PC.blend)
  const chan = synth('neige-courte', `'0.45*(random(0)*2-1)'`, PC.channel)
  const whine = synth('sifflement', `'0.012*sin(2*PI*15700*t)*exp(-t*3.5)'`, 1.0)
  const audio = path.join(parts, 'plan.wav')
  const piece = (input, from, to, at, tag, fadeIn = 0.04) =>
    `${input}atrim=${f3(from)}:${f3(to)},asetpts=PTS-STARTPTS,afade=in:d=${fadeIn},afade=out:st=${f3(to - from - 0.04)}:d=0.04,adelay=${ms(at)}:all=1[${tag}]`
  run([
    '-i', click, '-i', thump, '-i', hiss, '-i', chan, '-i', whine, '-i', wav['pc-menu'], '-i', wav['phone-menu'], '-i', wav['scene-pc'],
    '-filter_complex',
    [
      `[0:a]adelay=${ms(PC.off - 0.06)}:all=1[a0]`,
      `[1:a]adelay=${ms(PC.off)}:all=1[a1]`,
      `[2:a]highpass=f=400,lowpass=f=7000,afade=in:d=0.12,afade=out:st=${f3(PC.snow - 0.05)}:d=${f3(PC.blend + 0.05)},adelay=${ms(PC.off)}:all=1[a2]`,
      `[3:a]highpass=f=400,lowpass=f=7000,afade=in:d=0.03,afade=out:st=${f3(PC.channel - 0.06)}:d=0.06,adelay=${ms(boothAt - PC.channel)}:all=1[a3]`,
      `[4:a]afade=in:d=0.05,afade=out:st=0.7:d=0.3,adelay=${ms(PC.off)}:all=1[a4]`,
      `[5:a]asplit=2[g1][g2]`,
      piece('[g1]', PC.menu[0], PC.menu[1], gameAt, 'a5', PC.blend),
      piece('[g2]', PC.booth[0], PC.booth[1], boothAt, 'a6'),
      `[6:a]asplit=2[h1][h2]`,
      piece('[h1]', PHONE.menu[0], PHONE.menu[1], pcLen, 'a7', PHONE.wake),
      piece('[h2]', PHONE.play[0], PHONE.play[1], pcLen + phoneMenuLen, 'a8'),
      piece('[7:a]', SPLIT[0], SPLIT[1], pcLen + phoneLen, 'a9'),
      `[a0][a1][a2][a3][a4][a5][a6][a7][a8][a9]amix=inputs=10:normalize=0,apad,atrim=0:${f3(total)}[a]`,
    ].join(';'),
    '-map', '[a]', '-ar', '48000', '-ac', '2', audio,
  ])
  return { video, audio, length: total }
})()

// --- Carton -----------------------------------------------------------------------------
console.log('carton…')
const card = (() => {
  const d = CARD_LENGTH
  const video = path.join(parts, 'carton.mp4')
  run([
    '-loop', '1', '-framerate', String(FPS), '-i', L.card,
    '-vf', `format=yuv420p,fade=in:d=0.5,fade=out:st=${f3(d - 0.6)}:d=0.6`,
    '-t', f3(d), '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', video,
  ])
  const audio = path.join(parts, 'carton.wav')
  run(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', f3(d), audio])
  return { video, audio, length: d }
})()

// --- Assemblage -------------------------------------------------------------------------
console.log('assemblage…')
const all = [main, card]
const length = all.reduce((s, p) => s + p.length, 0)
run([
  ...all.flatMap((p) => ['-i', p.video]),
  ...all.flatMap((p) => ['-i', p.audio]),
  '-filter_complex',
  [
    `${all.map((_, i) => `[${i}:v]`).join('')}concat=n=${all.length}:v=1:a=0,noise=alls=3:allf=t[v]`,
    `${all.map((_, i) => `[${all.length + i}:a]`).join('')}concat=n=${all.length}:v=0:a=1,acompressor=threshold=-30dB:ratio=4:attack=3:release=150:makeup=8,loudnorm=I=-16:TP=-1.5:LRA=9,alimiter=limit=0.7:level=false,afade=out:st=${f3(length - 1.4)}:d=1.4[a]`,
  ].join(';'),
  '-map', '[v]', '-map', '[a]', '-t', f3(length),
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-maxrate', '12M', '-bufsize', '24M', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart',
  out,
])
console.log(`trailer (${length.toFixed(2)} s) :`, out)
