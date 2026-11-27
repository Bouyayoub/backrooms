import { resolveAssetUrl } from '../loading/assetLoader'
import { masterOutput, worldOutput } from './masterVolume'
import { logSound, soundLogId } from './trailerAudioLog'

// LECTEUR DE SONS PAR LA WEB AUDIO API, qui se manipule comme un lecteur
// <audio> (volume, currentTime, play, pause, loop, playbackRate) : le reste
// de soundManager n'a pas eu à changer.
//
// Pourquoi pas de simples <audio> : sur iPhone, leur volume est en lecture
// seule (tout jouait à fond) et iOS peut refuser de lancer un lecteur qui
// n'a jamais été démarré par un toucher (les cris de la mort restaient
// muets). La Web Audio API n'a besoin d'être débloquée qu'une fois, et son
// volume (un nœud de gain) marche partout.
//
// Chaque fichier est décodé à la première fois qu'on l'entend, puis gardé
// en mémoire ; au-delà de MAX_DECODED_BYTES, les sons les moins récemment
// utilisés sont oubliés (redécodés s'ils reviennent). Tous décodés, les sons
// du jeu pèseraient ~140 Mo : trop pour un téléphone.

// --- Contexte audio, débloqué au premier geste ------------------------------
let context: AudioContext | null = null
let unlocked = false

export function getAudioContext() {
  if (!context) {
    try {
      context = new AudioContext()
    } catch {
      return null
    }
  }
  // iOS met le contexte en "interrupted" (appel, app en arrière-plan) :
  // on le relance au prochain son ou au prochain geste
  if (context.state !== 'running') context.resume().catch(() => {})
  return context
}

// iOS : sans ce réglage, la Web Audio API se tait quand le téléphone est en
// mode silencieux (les <audio> ne le faisaient pas). Safari 16.4 et plus.
const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
if (session) {
  try {
    session.type = 'playback'
  } catch {
    // Réglage refusé : tant pis
  }
}

// Chaque geste relance le contexte s'il s'est endormi. Le tout premier joue
// en plus un son vide pendant le geste : c'est ce qu'attend iOS pour ouvrir
// la sortie audio.
function unlock() {
  const ctx = getAudioContext()
  if (!ctx || unlocked) return
  unlocked = true
  const source = ctx.createBufferSource()
  source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
  source.connect(ctx.destination)
  source.start(0)
}
for (const type of ['pointerdown', 'touchend', 'keydown'] as const) {
  window.addEventListener(type, unlock, { capture: true, passive: true })
}

// --- Fichiers décodés ---------------------------------------------------------
const MAX_DECODED_BYTES = 48_000_000

type Decoded = { buffer: Promise<AudioBuffer | null>; bytes: number; lastUsed: number }
const decoded = new Map<string, Decoded>()

function forgetOldest() {
  let total = 0
  decoded.forEach((entry) => (total += entry.bytes))
  if (total <= MAX_DECODED_BYTES) return
  // Les plus anciens d'abord. Un son oublié en cours de lecture continue :
  // c'est son lecteur qui garde le tampon jusqu'à la fin.
  const oldest = [...decoded.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed)
  for (const [src, entry] of oldest) {
    if (total <= MAX_DECODED_BYTES) break
    if (entry.bytes === 0) continue // encore en cours de décodage
    decoded.delete(src)
    total -= entry.bytes
  }
}

function loadBuffer(ctx: AudioContext, src: string) {
  let entry = decoded.get(src)
  if (!entry) {
    const created: Decoded = { buffer: Promise.resolve(null), bytes: 0, lastUsed: 0 }
    created.buffer = fetch(resolveAssetUrl(src))
      .then((response) => response.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        created.bytes = buffer.length * buffer.numberOfChannels * 4
        forgetOldest()
        return buffer
      })
      .catch(() => {
        decoded.delete(src) // fichier absent ou illisible : sans ce son
        return null
      })
    entry = created
    decoded.set(src, entry)
  }
  entry.lastUsed = performance.now()
  return entry.buffer
}

// --- Le lecteur ---------------------------------------------------------------
export class BufferPlayer {
  // Gardé pour ressembler à <audio> : un tampon lu plus lentement descend
  // toujours dans les graves (comme preservesPitch = false)
  preservesPitch = false
  // Panoramique stéréo (sons placés à gauche/droite), si demandé
  panner: StereoPannerNode | null = null

  private readonly src: string
  private readonly wantsPanner: boolean
  // Son de l'interface (écran de fin) : pas coupé avec ceux du monde
  private readonly ui: boolean
  private gain: GainNode | null = null
  private source: AudioBufferSourceNode | null = null
  private ownVolume = 1
  private rate = 1
  private looping = false
  private wanted = false // play() demandé, sans pause() depuis
  private offset = 0 // position (s) à l'arrêt
  private startedAt = 0 // heure du contexte au démarrage de la source
  private startOffset = 0 // position (s) au démarrage de la source
  private duration = 0
  private request = 0 // annule un démarrage en attente du décodage
  private readonly logId: string // journal du mode tournage (trailerAudioLog)

  constructor(src: string, options: { panner?: boolean; ui?: boolean } = {}) {
    this.src = src
    this.logId = soundLogId(src)
    this.wantsPanner = options.panner ?? false
    this.ui = options.ui ?? false
  }

  get paused() {
    return !this.wanted
  }

  get volume() {
    return this.ownVolume
  }
  set volume(value: number) {
    const before = this.ownVolume
    this.ownVolume = Math.min(1, Math.max(0, value))
    if (this.gain) this.gain.gain.value = this.ownVolume
    if (this.wanted && Math.abs(before - this.ownVolume) > 0.002) {
      logSound({ type: 'vol', id: this.logId, src: this.src, volume: this.ownVolume })
    }
  }

  get loop() {
    return this.looping
  }
  set loop(value: boolean) {
    this.looping = value
    if (this.source) this.source.loop = value
  }

  get playbackRate() {
    return this.rate
  }
  set playbackRate(value: number) {
    if (this.source && context) {
      this.startOffset = this.position(context)
      this.startedAt = context.currentTime
      this.source.playbackRate.value = value
    }
    this.rate = value
  }

  get currentTime() {
    return this.source && context ? this.position(context) : this.offset
  }
  set currentTime(value: number) {
    this.offset = Math.max(0, value)
    if (this.wanted) {
      this.logPlay()
      this.start()
    }
  }

  play() {
    if (!this.wanted) {
      this.wanted = true
      this.logPlay()
      this.start()
    }
    return Promise.resolve()
  }

  private logPlay() {
    logSound({ type: 'play', id: this.logId, src: this.src, volume: this.ownVolume, loop: this.looping, offset: this.offset, rate: this.rate })
  }

  pause() {
    if (!this.wanted) return
    logSound({ type: 'pause', id: this.logId, src: this.src })
    this.offset = this.currentTime
    this.wanted = false
    this.stopSource()
  }

  private position(ctx: AudioContext) {
    const position = this.startOffset + (ctx.currentTime - this.startedAt) * this.rate
    return this.looping && this.duration > 0 ? position % this.duration : Math.min(position, this.duration)
  }

  private output(ctx: AudioContext) {
    if (!this.gain) {
      this.gain = ctx.createGain()
      this.gain.gain.value = this.ownVolume
      let last: AudioNode = this.gain
      if (this.wantsPanner) {
        this.panner = ctx.createStereoPanner()
        last = last.connect(this.panner)
      }
      last.connect(this.ui ? masterOutput(ctx) : worldOutput(ctx))
    }
    return this.gain
  }

  // (Re)démarre la lecture à `offset`, dès que le fichier est décodé
  private start() {
    this.stopSource()
    const ctx = getAudioContext()
    if (!ctx) return
    const request = ++this.request
    loadBuffer(ctx, this.src).then((buffer) => {
      if (!buffer || request !== this.request || !this.wanted) return
      this.duration = buffer.duration
      // Comme <audio> : relancé après la fin, il repart du début
      let offset = this.offset
      if (offset >= buffer.duration) offset = this.looping ? offset % buffer.duration : 0
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = this.looping
      source.playbackRate.value = this.rate
      source.connect(this.output(ctx))
      source.onended = () => {
        if (this.source !== source) return
        this.source = null
        this.wanted = false
        this.offset = 0
      }
      source.start(0, offset)
      this.source = source
      this.startOffset = offset
      this.startedAt = ctx.currentTime
    })
  }

  private stopSource() {
    this.request++
    const source = this.source
    if (!source) return
    this.source = null
    source.onended = null
    try {
      source.stop()
    } catch {
      // Déjà arrêtée
    }
    source.disconnect()
  }
}
