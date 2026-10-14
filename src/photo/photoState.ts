import { playCameraShutter } from '../audio/soundManager'
import { isPlayerDead } from '../death/deathState'
import { getPhotos } from './photoStore'
import { MAX_PHOTOS } from './photoConfig'

type Listener = () => void

// Délai minimum entre deux photos (le flash et son bruit vont attirer le
// monstre plus tard, autant empêcher de mitrailler dès maintenant).
const COOLDOWN_MS = 1200

// Le viseur et la galerie sont les deux "modes" de l'appareil : ils ne
// peuvent pas être ouverts en même temps, d'où leur présence dans le même
// module (chacun doit connaître l'état de l'autre).
let viewfinderOpen = false
let galleryOpen = false
let shotCount = 0
let fullWarningCount = 0
let lastShotTime = -Infinity
let pendingCapture = false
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

export function isGalleryOpen() {
  return galleryOpen
}

// Nombre de photos prises depuis le lancement : sert de "signal" aux
// composants qui doivent réagir à chaque nouveau flash (l'écran blanc).
export function getShotCount() {
  return shotCount
}

// Nombre de fois où le joueur a tenté une photo appareil plein : sert de
// signal pour afficher le message "Appareil plein".
export function getFullWarningCount() {
  return fullWarningCount
}

// Horaire (performance.now) de la dernière photo : lu chaque frame par la
// lumière du flash pour calculer son intensité.
export function getLastShotTime() {
  return lastShotTime
}

export function openViewfinder() {
  if (viewfinderOpen || galleryOpen) return
  viewfinderOpen = true
  notify()
}

export function closeViewfinder() {
  if (!viewfinderOpen) return
  viewfinderOpen = false
  notify()
}

export function openGallery() {
  if (galleryOpen || isPlayerDead()) return
  viewfinderOpen = false
  galleryOpen = true
  notify()
}

export function closeGallery() {
  if (!galleryOpen) return
  galleryOpen = false
  notify()
}

export function toggleGallery() {
  if (galleryOpen) closeGallery()
  else openGallery()
}

export function takePhoto() {
  if (!viewfinderOpen) return

  // Appareil plein : ni flash, ni son, ni photo (le monstre n'entend rien)
  if (getPhotos().length >= MAX_PHOTOS) {
    fullWarningCount += 1
    notify()
    return
  }

  const now = performance.now()
  if (now - lastShotTime < COOLDOWN_MS) return

  lastShotTime = now
  shotCount += 1
  pendingCapture = true
  playCameraShutter()
  notify()
}

// Lue par PhotoCapture après chaque rendu : la capture ne peut pas se faire
// ici (on n'a pas accès au canvas, et l'image n'existe qu'au moment du
// rendu), on la demande donc et PhotoCapture l'exécute à la frame suivante.
// Retourne true une seule fois par photo.
export function consumePendingCapture() {
  const pending = pendingCapture
  pendingCapture = false
  return pending
}

// Même touche/bouton pour ouvrir le viseur puis déclencher la photo.
export function pressCamera() {
  if (galleryOpen || isPlayerDead()) return
  if (viewfinderOpen) takePhoto()
  else openViewfinder()
}
