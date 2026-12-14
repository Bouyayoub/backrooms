// OUTIL (hors jeu) : bande-son du trailer, appelé par capture-trailer.mjs.
// Rejoue tous les sons que le jeu a joués pendant la capture (journal audio
// de trailer-shim.js : lectures, pauses, changements de volume), aux mêmes
// instants, puis normalise le niveau. Aucune musique ni son ajouté.
//   node tools/trailer/mix-trailer.mjs <capture.audio.json> <sortie.wav> [--brut]
// --brut : sans normalisation du niveau (montage de plusieurs captures,
// normalisé une seule fois à la fin, voir tools/trailer/montage-sortie.mjs)
import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import ff from 'ffmpeg-static'

// --- Réglages du mixage -------------------------------------------------------------
// Les volumes du jeu sont réglés pour jouer, pas pour une bande-annonce :
// gain par fichier
const GAIN = {
  'footstep1.wav': 2,
  'footstep2.wav': 2,
  'footstep3.wav': 2,
  'light-crackle.wav': 0.45,
  'monster_scream.wav': 5,
  'entity_scream.mp3': 1.6,
  'elevator_ding.wav': 1.4,
  'water_steps.mp3': 1.6,
  'vent_rattle.mp3': 1.8,
  // Devlog #4 : le cœur, seul sous le noir et le carton de fin
  'heartbeat.wav': 2.5,
  'steam_hiss.mp3': 0.5,
  'flashlight_click.mp3': 2,
}
// Réglages propres à un montage : MIX_GAIN='{"fichier.wav": 0.2}'
Object.assign(GAIN, JSON.parse(process.env.MIX_GAIN || '{}'))
// Shots du scénario (src/trailer/shots.ts) pendant lesquels tout se tait
const SILENT_SHOTS = []
// Niveau final (LUFS) et crête max (dB)
const LOUDNESS = 'loudnorm=I=-15:TP=-1.5:LRA=11'

const SR = 48000
const AUDIO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/audio')
const [logPath, outPath, mode] = process.argv.slice(2)
if (!logPath || !outPath) throw new Error('usage : node tools/trailer/mix-trailer.mjs <capture.audio.json> <sortie.wav>')
const log = JSON.parse(fs.readFileSync(logPath, 'utf8'))
const DURATION = log.to - log.from
const N = Math.ceil(DURATION * SR)
const L = new Float32Array(N)
const R = new Float32Array(N)

// Le jeu lit ses sons depuis des copies en mémoire (blob:) : on retrouve le
// fichier par sa taille
const files = fs.readdirSync(AUDIO_DIR).map((name) => ({ name, size: fs.statSync(path.join(AUDIO_DIR, name)).size }))
const fileOf = (src) => files.find((f) => src.endsWith('/audio/' + f.name)) || files.find((f) => f.size === log.blobs[src])

const decoded = {}
function decode(name) {
  if (!decoded[name]) {
    const buf = execFileSync(ff, ['-v', 'error', '-i', path.join(AUDIO_DIR, name), '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 })
    decoded[name] = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length))
  }
  return decoded[name]
}

// Place un son de `start` à `end` (s), avec un volume par paliers
// `steps` = [[instant, volume], ...], en boucle ou non, depuis `offset` (s),
// à la vitesse `rate` (plus lent = plus grave, comme dans le jeu)
function place(name, start, end, steps, loop, offset = 0, rate = 1) {
  const pcm = decode(name)
  const frames = pcm.length / 2
  const gain = GAIN[name] ?? 1
  const s0 = Math.max(0, Math.round(start * SR))
  const s1 = Math.min(N, Math.round(end * SR))
  let pos = offset * SR + Math.max(0, -Math.round(start * SR)) * rate
  let k = 0
  for (let i = s0; i < s1; i++, pos += rate) {
    if (pos >= frames) {
      if (!loop) break
      pos %= frames
    }
    const src = Math.floor(pos)
    const t = i / SR
    while (k < steps.length - 1 && steps[k + 1][0] <= t) k++
    // Fondu de 5 ms à chaque bout : pas de clic
    const edge = Math.min(1, (i - s0) / 240, (s1 - i) / 240)
    const v = steps[k][1] * gain * edge
    L[i] += pcm[src * 2] * v
    R[i] += pcm[src * 2 + 1] * v
  }
}

// --- Sons du jeu ----------------------------------------------------------------------
const events = log.audio.map((e) => ({ ...e, time: (e.t - log.t0) / 1000 - log.from }))
const bySrc = {}
// Un lecteur = un identifiant (journal Web Audio du jeu), sinon le fichier
events.forEach((e) => (bySrc[e.id ?? e.src] ||= []).push(e))
const used = {}
for (const list of Object.values(bySrc)) {
  const src = list[0].src
  const file = fileOf(src)
  if (!file) {
    console.log('son inconnu', src)
    continue
  }
  list.forEach((e, i) => {
    if (e.type !== 'play') return
    // Il dure jusqu'à la lecture ou la pause suivante du même son
    const rest = list.slice(i + 1)
    const next = rest.find((n) => n.type === 'pause' || n.type === 'play')
    const end = next ? next.time : DURATION
    if (end <= 0) return
    // Boucle coupée aussitôt lancée (une image, le temps qu'un état se mette
    // à jour) : pas un vrai son
    if (e.loop && end - e.time < 0.12) return
    const steps = [[e.time, e.volume], ...rest.filter((n) => n.type === 'vol' && n.time < end).map((n) => [n.time, n.volume])]
    place(file.name, e.time, end, steps, e.loop, e.offset, e.rate ?? 1)
    used[file.name] = (used[file.name] ?? 0) + 1
  })
}
console.log('sons placés :', used)

// --- Silences (fondus de 30 ms) -------------------------------------------------------
const shotRange = (name) => {
  const index = log.shots.findIndex((s) => s.name === name)
  if (index < 0) return null
  const start = log.shots[index].start - log.from
  const end = index + 1 < log.shots.length ? log.shots[index + 1].start - log.from : DURATION
  return [start, end]
}
for (const [from, to] of SILENT_SHOTS.map(shotRange).filter(Boolean)) {
  for (let i = 0; i < N; i++) {
    const t = i / SR
    const g = Math.min(1, Math.max(0, (from - t) / 0.03) + Math.max(0, (t - to) / 0.03))
    if (g < 1) {
      L[i] *= g
      R[i] *= g
    }
  }
}

// --- Écriture -------------------------------------------------------------------------
const out = Buffer.alloc(N * 8)
for (let i = 0; i < N; i++) {
  out.writeFloatLE(L[i], i * 8)
  out.writeFloatLE(R[i], i * 8 + 4)
}
const raw = outPath + '.f32'
fs.writeFileSync(raw, out)
execFileSync(ff, ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', raw, ...(mode === '--brut' ? [] : ['-af', LOUDNESS]), '-ar', String(SR), outPath])
fs.unlinkSync(raw)
console.log('bande-son :', outPath)
