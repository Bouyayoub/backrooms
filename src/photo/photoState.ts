import { playCameraShutter } from '../audio/soundManager'

type Listener = () => void

// Délai minimum entre deux photos (le flash et son bruit vont attirer le
// monstre plus tard, autant empêcher de mitrailler dès maintenant).
const COOLDOWN_MS = 1200

let viewfinderOpen = false
let shotCount = 0
let lastShotTime = -Infinity
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribePhoto(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isViewfinderOpen() {
  return viewfinderOpen
}

// Nombre de photos prises depuis le lancement : sert de "signal" aux
// composants qui doivent réagir à chaque nouveau flash (l'écran blanc).
export function getShotCount() {
  return shotCount
}

// Horaire (performance.now) de la dernière photo : lu chaque frame par la
// lumière du flash pour calculer son intensité.
export function getLastShotTime() {
  return lastShotTime
}

export function openViewfinder() {
  if (viewfinderOpen) return
  viewfinderOpen = true
  notify()
}

export function closeViewfinder() {
  if (!viewfinderOpen) return
  viewfinderOpen = false
  notify()
}

export function takePhoto() {
  if (!viewfinderOpen) return
  const now = performance.now()
  if (now - lastShotTime < COOLDOWN_MS) return

  lastShotTime = now
  shotCount += 1
  playCameraShutter()
  notify()
}

// Même touche/bouton pour ouvrir le viseur puis déclencher la photo.
export function pressCamera() {
  if (viewfinderOpen) takePhoto()
  else openViewfinder()
}
