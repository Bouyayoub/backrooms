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
