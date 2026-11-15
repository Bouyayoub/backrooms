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

// DÉPLACEMENT SCRIPTÉ (monter ou descendre une échelle, se hisser sur un
// rebord) : le joueur suit une suite de points (position au sol et hauteur
// des pieds) pendant `duration` secondes, sans pouvoir bouger ;
// PlayerController l'applique. `t` (secondes) : moment du passage à ce
// point ; sans `t`, chaque tronçon dure la même part du temps total.
// `segment` : réglages du tronçon qui PART de ce point (animation, direction
// du corps...), prioritaires sur ceux du déplacement entier. Ex. pour une
// échelle : marcher jusqu'au pied, grimper le long des barreaux, puis
// enjamber le bord en marchant.
export type ScriptedMoveOptions = {
  animation?: AnimationName
  // Direction du corps (yaw, même convention que le regard)
  facingYaw?: number
  // Vitesse de lecture de l'animation (négative = à l'envers)
  animationTimeScale?: number
}
export type ScriptedPoint = { x: number; z: number; feetY: number; t?: number; segment?: ScriptedMoveOptions }
let scriptedMove: {
  points: ScriptedPoint[]
  duration: number
  elapsed: number
  options: ScriptedMoveOptions
  segment: number
} | null = null

export function requestScriptedMove(points: ScriptedPoint[], duration: number, options: ScriptedMoveOptions = {}) {
  if (points.length < 2) return
  scriptedMove = { points, duration, elapsed: 0, options, segment: 0 }
}

// Réglages en cours : ceux du déplacement, complétés par ceux du tronçon
export function getScriptedMoveOptions(): ScriptedMoveOptions | null {
  if (!scriptedMove) return null
  return { ...scriptedMove.options, ...scriptedMove.points[scriptedMove.segment].segment }
}

export function isScriptedMoveActive() {
  return scriptedMove !== null
}

// Avance le déplacement de `delta` secondes et donne la position à
// appliquer (le dernier point à la fin, puis null)
const scriptedPosition: ScriptedPoint = { x: 0, z: 0, feetY: 0 }
export function stepScriptedMove(delta: number): ScriptedPoint | null {
  if (!scriptedMove) return null
  const { points, duration } = scriptedMove
  scriptedMove.elapsed += delta
  const progress = Math.min(1, scriptedMove.elapsed / duration)
  scriptedMove.segment = sampleScriptedPath(points, duration, progress * duration, scriptedPosition)
  if (progress >= 1) scriptedMove = null
  return scriptedPosition
}

// Position sur un trajet scripté au temps `time` (s), écrite dans `out` ;
// renvoie le numéro du tronçon en cours. Fonction pure : sert aussi à
// l'aperçu des animations (debug)
export function sampleScriptedPath(points: ScriptedPoint[], duration: number, time: number, out: ScriptedPoint) {
  const progress = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 1
  let index: number
  let t: number
  if (points[0].t !== undefined) {
    // Temps donnés : le tronçon en cours
    const now = progress * duration
    index = 0
    while (index < points.length - 2 && (points[index + 1].t ?? 0) < now) index++
    const t0 = points[index].t ?? 0
    const t1 = points[index + 1].t ?? duration
    t = t1 > t0 ? Math.min(1, Math.max(0, (now - t0) / (t1 - t0))) : 1
  } else {
    // Chaque tronçon dure la même part du temps total
    const scaled = progress * (points.length - 1)
    index = Math.min(points.length - 2, Math.floor(scaled))
    t = scaled - index
  }
  const a = points[index]
  const b = points[index + 1]
  out.x = a.x + (b.x - a.x) * t
  out.z = a.z + (b.z - a.z) * t
  out.feetY = a.feetY + (b.feetY - a.feetY) * t
  return index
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
