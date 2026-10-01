const FOOTSTEP_SOURCES = ['/audio/footstep1.wav', '/audio/footstep2.wav', '/audio/footstep3.wav']

const footstepAudios = FOOTSTEP_SOURCES.map((src) => {
  const audio = new Audio(src)
  audio.volume = 0.05
  return audio
})
let footstepIndex = 0

// TODO: remplacer par un vrai son d'atterrissage une fois ajouté dans
// public/audio — en attendant, réutilise un bruit de pas pour éviter le 404.
const landingAudio = new Audio('/audio/footstep1.wav')
landingAudio.volume = 0.2

const doorOpenAudio = new Audio('/audio/door_open.wav')
doorOpenAudio.volume = 0.6

const cameraShutterAudio = new Audio('/audio/camera_shutter.wav')
cameraShutterAudio.volume = 0.6

const ambientAudio = new Audio('/audio/light-crackle.wav')
ambientAudio.loop = true
ambientAudio.volume = 0.95
let ambientStarted = false

// Alterne les 3 sons de pas les uns après les autres (pas aléatoire), pour
// une cadence de marche cohérente plutôt qu'une répétition identique.
export function playFootstep() {
  const audio = footstepAudios[footstepIndex]
  footstepIndex = (footstepIndex + 1) % footstepAudios.length
  audio.currentTime = 0
  audio.play().catch(() => {})
}

export function playLanding() {
  landingAudio.currentTime = 0
  landingAudio.play().catch(() => {})
}

export function playDoorOpen() {
  doorOpenAudio.currentTime = 0
  doorOpenAudio.play().catch(() => {})
}

export function playCameraShutter() {
  cameraShutterAudio.currentTime = 0
  cameraShutterAudio.play().catch(() => {})
}

// Les navigateurs bloquent la lecture audio tant qu'aucun geste utilisateur
// n'a eu lieu sur la page. On retente si le premier appel a été refusé.
export function ensureAmbientStarted() {
  if (ambientStarted) return
  ambientStarted = true
  ambientAudio.play().catch(() => {
    ambientStarted = false
  })
}
