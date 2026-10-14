import { resolveAssetUrl } from '../loading/assetLoader'

// Les sons sont créés au premier besoin plutôt qu'au chargement du fichier :
// à ce moment-là, l'écran de chargement a déjà récupéré leur fichier
// (resolveAssetUrl renvoie la copie en mémoire), alors qu'un `new Audio()`
// immédiat lancerait un deuxième téléchargement en parallèle.
function lazyAudio(src: string, setup: (audio: HTMLAudioElement) => void) {
  let audio: HTMLAudioElement | null = null
  return () => {
    if (!audio) {
      audio = new Audio(resolveAssetUrl(src))
      setup(audio)
    }
    return audio
  }
}

const FOOTSTEP_SOURCES = ['/audio/footstep1.wav', '/audio/footstep2.wav', '/audio/footstep3.wav']

const footstepAudios = FOOTSTEP_SOURCES.map((src) =>
  lazyAudio(src, (audio) => {
    audio.volume = 0.05
  }),
)
let footstepIndex = 0

// TODO: remplacer par un vrai son d'atterrissage une fois ajouté dans
// public/audio — en attendant, réutilise un bruit de pas pour éviter le 404.
const landingAudio = lazyAudio('/audio/footstep1.wav', (audio) => {
  audio.volume = 0.2
})

const doorOpenAudio = lazyAudio('/audio/door_open.wav', (audio) => {
  audio.volume = 0.6
})

const cameraShutterAudio = lazyAudio('/audio/camera_shutter.wav', (audio) => {
  audio.volume = 0.6
})

const ambientAudio = lazyAudio('/audio/light-crackle.wav', (audio) => {
  audio.loop = true
  audio.volume = 0.95
})
let ambientStarted = false

// Alterne les 3 sons de pas les uns après les autres (pas aléatoire), pour
// une cadence de marche cohérente plutôt qu'une répétition identique.
export function playFootstep() {
  const audio = footstepAudios[footstepIndex]()
  footstepIndex = (footstepIndex + 1) % footstepAudios.length
  audio.currentTime = 0
  audio.play().catch(() => {})
}

export function playLanding() {
  const audio = landingAudio()
  audio.currentTime = 0
  audio.play().catch(() => {})
}

export function playDoorOpen() {
  const audio = doorOpenAudio()
  audio.currentTime = 0
  audio.play().catch(() => {})
}

export function playCameraShutter() {
  const audio = cameraShutterAudio()
  audio.currentTime = 0
  audio.play().catch(() => {})
}

// Les navigateurs bloquent la lecture audio tant qu'aucun geste utilisateur
// n'a eu lieu sur la page. On retente si le premier appel a été refusé.
export function ensureAmbientStarted() {
  if (ambientStarted) return
  ambientStarted = true
  ambientAudio().play().catch(() => {
    ambientStarted = false
  })
}

// --- Énigme 8 (néons) et mort ------------------------------------------------
// Ces fichiers ne sont pas encore dans public/audio : tant qu'ils manquent,
// la lecture échoue en silence (le .catch), le jeu fonctionne sans son.
// Une fois déposés, les ajouter à assetManifest.ts.

function playOnce(getAudio: () => HTMLAudioElement, volume = 1) {
  const audio = getAudio()
  audio.volume = Math.min(1, Math.max(0, volume))
  audio.currentTime = 0
  audio.play().catch(() => {})
}

// Son en boucle qu'on démarre/arrête (bourdonnement, respiration...)
function loop(getAudio: () => HTMLAudioElement, playing: boolean, volume = 1) {
  const audio = getAudio()
  audio.volume = Math.min(1, Math.max(0, volume))
  if (playing && audio.paused) audio.play().catch(() => {})
  else if (!playing && !audio.paused) audio.pause()
}

const neonOnAudio = lazyAudio('/audio/neon_on.wav', () => {})
const neonOffAudio = lazyAudio('/audio/neon_off.wav', () => {})
const neonFlickerAudio = lazyAudio('/audio/neon_flicker.wav', () => {})
const neonHumAudio = lazyAudio('/audio/neon_hum.mp3', (audio) => {
  audio.loop = true
})
const heartbeatAudio = lazyAudio('/audio/heartbeat.mp3', (audio) => {
  audio.loop = true
})
const monsterBreathingAudio = lazyAudio('/audio/monster_breathing.mp3', (audio) => {
  audio.loop = true
})
const monsterScreamAudio = lazyAudio('/audio/monster_scream.wav', () => {})
const deathImpactAudio = lazyAudio('/audio/death_impact.wav', () => {})

export function playNeonOn(volume = 0.6) {
  playOnce(neonOnAudio, volume)
}

export function playNeonOff(volume = 0.6) {
  playOnce(neonOffAudio, volume)
}

export function playNeonFlicker(volume = 0.5) {
  playOnce(neonFlickerAudio, volume)
}

export function setNeonHum(playing: boolean, volume = 0.3) {
  loop(neonHumAudio, playing, volume)
}

export function setHeartbeat(playing: boolean) {
  loop(heartbeatAudio, playing, 0.8)
}

export function setMonsterBreathing(playing: boolean) {
  loop(monsterBreathingAudio, playing, 0.9)
}

export function playMonsterScream() {
  playOnce(monsterScreamAudio, 1)
}

export function playDeathImpact() {
  playOnce(deathImpactAudio, 1)
}
