import { playCameraShutter } from '../audio/soundManager'
import { isPlayerDead } from '../death/deathState'
import { getPhotos } from './photoStore'
import { MAX_PHOTOS } from './photoConfig'
import { CAMERA_PUT_AWAY_DURATION, CAMERA_RAISE_DELAY, cameraClipSpeedup } from './heldCameraPose'
import {
  getControlOverride,
  getLocomotion,
  isForcedCrouch,
  isPlayerGrounded,
  isScriptedMoveActive,
  playerPosition,
} from '../player/playerState'
import { isCrouching } from '../input/actionInput'
import { emitNoise } from '../gameplay/noiseState'

type Listener = () => void

// Délai minimum entre deux photos (le flash et son bruit attirent les
// créatures : on ne peut pas mitrailler).
const COOLDOWN_MS = 1200

// Le viseur et la galerie sont les deux "modes" de l'appareil : ils ne
// peuvent pas être ouverts en même temps, d'où leur présence dans le même
// module (chacun doit connaître l'état de l'autre).
let viewfinderOpen = false
// Le viseur s'ouvre en deux temps : le personnage sort d'abord son appareil
// (animation « takephoto »), et le viseur n'est prêt (interface affichée,
// caméra aux yeux, photo possible) qu'une fois l'appareil dans ses mains
let viewfinderReady = false
let readyTimer: ReturnType<typeof setTimeout> | undefined
// L'animation de l'appareil est-elle jouée pour cette ouverture du viseur ?
let cameraPose = false
// Fin (performance.now) de l'animation « ranger l'appareil »
let putAwayUntil = 0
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

// Appareil dans les mains : l'interface du viseur s'affiche, la caméra
// passe aux yeux et la photo peut être prise
export function isViewfinderReady() {
  return viewfinderReady
}

// Le personnage sort / tient son appareil (animation « takephoto »)
export function isCameraPoseShown() {
  return viewfinderOpen && cameraPose
}

// Le personnage range son appareil (animation « putawaycamera »)
export function isPuttingAwayCamera() {
  return performance.now() < putAwayUntil
}

// Le joueur bouge pendant qu'il range l'appareil : l'animation s'arrête là
export function cancelCameraPutAway() {
  putAwayUntil = 0
}

// La pose de l'appareil est une animation debout, immobile : pas dans
// l'eau, accroupi, en l'air, ni pendant une action scriptée (échelle, banc...)
function cameraPoseAllowed() {
  return (
    getLocomotion() === 'walk' &&
    isPlayerGrounded() &&
    !isCrouching() &&
    !isForcedCrouch() &&
    !isScriptedMoveActive() &&
    getControlOverride() === null
  )
}

function resetViewfinder() {
  clearTimeout(readyTimer)
  viewfinderOpen = false
  viewfinderReady = false
  cameraPose = false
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

// instant : viseur prêt tout de suite, sans sortir l'appareil (bande-annonce)
export function openViewfinder(options: { instant?: boolean } = {}) {
  if (viewfinderOpen || galleryOpen) return
  // Pas d'appareil pendant un trajet imposé (glissade dans un tuyau,
  // échelle, levier...) ni quand un objet a pris la main (caisse, banc)
  if (!options.instant && (isScriptedMoveActive() || getControlOverride() !== null)) return
  viewfinderOpen = true
  putAwayUntil = 0
  cameraPose = !options.instant && cameraPoseAllowed()
  if (cameraPose) {
    viewfinderReady = false
    readyTimer = setTimeout(() => {
      viewfinderReady = true
      notify()
    }, (CAMERA_RAISE_DELAY / cameraClipSpeedup()) * 1000)
  } else {
    viewfinderReady = true
  }
  notify()
}

// putAway : false = l'appareil disparaît sans animation (mort du joueur)
// force : fermé par la mort elle-même ; sinon, impossible de quitter le
// viseur pendant une mort (le nounours piégé se regarde à travers lui)
export function closeViewfinder(options: { putAway?: boolean; force?: boolean } = {}) {
  if (!viewfinderOpen) return
  if (isPlayerDead() && !options.force) return
  // Appareil déjà dans les mains : le personnage le range
  if (cameraPose && viewfinderReady && options.putAway !== false) {
    putAwayUntil = performance.now() + (CAMERA_PUT_AWAY_DURATION / cameraClipSpeedup()) * 1000
  }
  resetViewfinder()
  notify()
}

export function openGallery() {
  if (galleryOpen || isPlayerDead()) return
  resetViewfinder()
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
  // Pas encore d'appareil dans les mains
  if (!viewfinderReady) return
  // Trajet imposé commencé entre-temps
  if (isScriptedMoveActive()) return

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
  // Les créatures qui chassent au bruit l'entendent (voir noiseState)
  emitNoise(playerPosition.x, playerPosition.z, 'flash')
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

// Même touche/bouton pour ouvrir le viseur puis déclencher la photo (sans
// effet tant que l'appareil n'est pas sorti).
export function pressCamera() {
  if (galleryOpen || isPlayerDead()) return
  if (viewfinderOpen) takePhoto()
  else openViewfinder()
}
