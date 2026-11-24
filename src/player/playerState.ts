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
// `feetY` : hauteur des pieds voulue (salle à plusieurs niveaux, tunnel sous
// un quai...) ; sans elle, on se pose sur le sol le plus haut.
let pendingTeleport: { x: number; z: number; feetY?: number } | null = null

export function requestTeleport(x: number, z: number, feetY?: number) {
  pendingTeleport = { x, z, feetY }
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
  // Hauteur des yeux (caméra) imposée : assis, sur un toboggan...
  eyeHeight?: number
  // Caché aux yeux de l'autre joueur (dans un tuyau de la salle A3)
  hidden?: boolean
  // Traverse les obstacles : le trajet est entièrement imposé (dans un
  // tuyau, qui est lui-même un obstacle pour qui marche à côté)
  passThrough?: boolean
  // Caméra placée devant le personnage et tournée vers lui (glissade dans
  // un tuyau, voir PlayerController)
  frontCamera?: FrontCamera
}

// Caméra de face : `place` écrit dans `out` sa position (monde) pour un
// personnage dont les pieds sont en (x, feetY, z) — par exemple un peu plus
// loin dans le tuyau où il glisse ; elle vise le personnage à `height` m
// au-dessus de ses pieds.
export type FrontCamera = {
  place: (x: number, feetY: number, z: number, out: Vector3) => void
  height: number
}
export type ScriptedPoint = { x: number; z: number; feetY: number; t?: number; segment?: ScriptedMoveOptions }
let scriptedMove: {
  points: ScriptedPoint[]
  duration: number
  elapsed: number
  options: ScriptedMoveOptions
  segment: number
  onDone?: () => void
} | null = null

// `onDone` : appelé à l'arrivée (ex. s'asseoir : la posture assise prend
// le relais du trajet)
export function requestScriptedMove(
  points: ScriptedPoint[],
  duration: number,
  options: ScriptedMoveOptions = {},
  onDone?: () => void,
) {
  if (points.length < 2) return
  scriptedMove = { points, duration, elapsed: 0, options, segment: 0, onDone }
}

// Temps écoulé depuis le début du déplacement scripté en cours (null s'il
// n'y en a pas) : un levier, un bouton s'animent en suivant la main
export function getScriptedMoveElapsed() {
  return scriptedMove ? scriptedMove.elapsed : null
}

// Réglages en cours : ceux du déplacement, complétés par ceux du tronçon
export function getScriptedMoveOptions(): ScriptedMoveOptions | null {
  if (!scriptedMove) return null
  return { ...scriptedMove.options, ...scriptedMove.points[scriptedMove.segment].segment }
}

// Arrêt net (téléportation : réapparition, ascenseur), sans onDone
export function cancelScriptedMove() {
  scriptedMove = null
}

// Le personnage doit-il être caché à l'autre joueur ?
export function isPlayerHiddenFromOthers() {
  return getScriptedMoveOptions()?.hidden === true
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
  if (progress >= 1) {
    const done = scriptedMove.onDone
    scriptedMove = null
    done?.()
  }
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

// CONTRÔLE DÉLÉGUÉ : un objet prend la main sur les déplacements du joueur
// tant qu'il est actif (pousser une caisse, rester assis). À chaque frame,
// PlayerController lui donne l'entrée (avant/côté, repère du regard) et
// applique le déplacement monde qu'il renvoie ; l'animation et la direction
// du corps sont les siennes. Les collisions s'appliquent toujours.
export type ControlOverride = {
  update(delta: number, input: { x: number; z: number }, yaw: number): { dx: number; dz: number }
  animation: AnimationName
  animationTimeScale?: number
  facingYaw: number
  eyeHeight?: number
}
let controlOverride: ControlOverride | null = null

export function setControlOverride(next: ControlOverride | null) {
  controlOverride = next
}

export function getControlOverride() {
  return controlOverride
}

// Direction imposée au corps (échelle, levier, caisse...), ou undefined :
// le corps suit alors le regard
export function getBodyFacingYaw(): number | undefined {
  return getScriptedMoveOptions()?.facingYaw ?? controlOverride?.facingYaw
}

// MODE DE DÉPLACEMENT libre du joueur, décidé par PlayerController : à
// pied, à la nage (eau trop profonde pour avoir pied), ou en rampant (sous
// un plafond trop bas pour rester accroupi). Sert à l'animation.
export type Locomotion = 'walk' | 'swim' | 'crawl'
let locomotion: Locomotion = 'walk'

export function setLocomotion(value: Locomotion) {
  locomotion = value
}

export function getLocomotion() {
  return locomotion
}

// Les pieds dans une eau peu profonde (on marche, plus lentement) : voir
// WADE_* dans locomotionConfig
let wading = false

export function setWading(value: boolean) {
  wading = value
}

export function isWading() {
  return wading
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

// Vue en première personne imposée (zones noires du niveau -2, voir
// PlayerController) : le joueur ne voit pas son personnage sortir
// l'appareil photo, on accélère donc cette animation (voir photoState)
let firstPersonView = false

export function setFirstPersonView(value: boolean) {
  firstPersonView = value
}

export function isFirstPersonView() {
  return firstPersonView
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
