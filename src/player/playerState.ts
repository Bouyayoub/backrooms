import { Vector3 } from 'three'
import type { AnimationName } from './characterModelShared'

// Position du joueur, mise à jour par PlayerController à chaque frame, lue
// par tout système qui a besoin de savoir où il se trouve (plaques de
// pression, futurs déclencheurs, IA du monstre...).
export const playerPosition = new Vector3()

// Idem pour savoir s'il est au sol (pas en train de sauter) — utile pour
// qu'un déclencheur au sol (plaque de pression...) ignore un joueur qui
// passe simplement au-dessus en sautant.
let grounded = true

export function setPlayerGrounded(value: boolean) {
  grounded = value
}

export function isPlayerGrounded() {
  return grounded
}

// Téléportation demandée (réapparition après une mort) : appliquée par
// PlayerController au début de la frame suivante.
let pendingTeleport: { x: number; z: number } | null = null

export function requestTeleport(x: number, z: number) {
  pendingTeleport = { x, z }
}

export function consumeTeleport() {
  const teleport = pendingTeleport
  pendingTeleport = null
  return teleport
}

// Accroupi forcé : le joueur est sous un plafond bas (conduit) et ne peut
// pas se relever, même touche relâchée. Sert à l'animation (CharacterModel).
let forcedCrouch = false

export function setForcedCrouch(value: boolean) {
  forcedCrouch = value
}

export function isForcedCrouch() {
  return forcedCrouch
}

// Hauteur actuelle des yeux au-dessus du sol (varie en douceur entre debout
// et accroupi) — sert à positionner verticalement le modèle 3D du joueur,
// dont les pieds doivent rester au sol pendant que la caméra, elle, est à
// hauteur des yeux.
let eyeHeight = 1.6

export function setEyeHeight(value: number) {
  eyeHeight = value
}

export function getEyeHeight() {
  return eyeHeight
}

// Avancement de la transition caméra entre la vue troisième personne (0) et
// la vue aux yeux du personnage pendant le viseur (1). Le modèle 3D se masque
// quand on approche de 1, et la sensibilité du regard baisse avec le zoom.
let cameraBlend = 0

export function setCameraBlend(value: number) {
  cameraBlend = value
}

export function getCameraBlend() {
  return cameraBlend
}

// Distance réelle entre la tête du joueur et la caméra troisième personne,
// raccourcie quand un mur est derrière lui (voir PlayerController). Le
// modèle 3D se masque quand la caméra est presque dans sa tête.
let cameraDistance = Infinity

export function setCameraDistance(value: number) {
  cameraDistance = value
}

export function getCameraDistance() {
  return cameraDistance
}

// Animation actuellement jouée par le personnage local, calculée par
// CharacterModel — republiée ici pour que NetworkSync puisse l'envoyer à
// l'autre joueur sans recalculer la même logique une seconde fois.
let localAnimationName: AnimationName = 'idle'

export function setLocalAnimationName(value: AnimationName) {
  localAnimationName = value
}

export function getLocalAnimationName() {
  return localAnimationName
}
