import * as THREE from 'three'
import type { AnimationName } from '../player/characterModelShared'
import { isFirstPersonView } from '../player/playerState'

// Appareil photo tenu par le personnage pendant le clip « takephoto »
// (Mixamo « Texting While Standing », début du clip : les mains montent puis
// restent immobiles, comme tenant un téléphone) et « putawaycamera » (fin du
// même clip : les mains redescendent).

export const HELD_CAMERA_PATH = '/models/props/photo_camera.glb'

// Vitesse de lecture des deux clips (partagée avec le joueur distant, voir
// CLIP_TIME_SCALE dans characterModelShared)
export const CAMERA_CLIP_SPEED = 1.5
// En première personne (labyrinthe du -2), on ne voit pas le personnage
// sortir ni ranger l'appareil : animation (et attente du viseur) 2 fois plus
// rapides, pour ne pas faire attendre le joueur devant rien
const FIRST_PERSON_SPEEDUP = 2
export function cameraClipSpeedup() {
  return isFirstPersonView() ? FIRST_PERSON_SPEEDUP : 1
}

// Temps du clip « takephoto » (vitesse 1) où les mains arrivent en position
// et ne bougent plus : l'appareil apparaît à cet instant
export const CAMERA_IN_HANDS_AT = 2.05
// Temps du clip « putawaycamera » (vitesse 1) où les mains commencent à se
// séparer : l'appareil disparaît
export const CAMERA_PUT_AWAY_AT = 0.25
// Durée du clip « putawaycamera » (vitesse 1)
export const PUT_AWAY_CLIP_DURATION = 2.2

// Temps réel entre l'ouverture du viseur et l'appareil dans les mains
export const CAMERA_RAISE_DELAY = CAMERA_IN_HANDS_AT / CAMERA_CLIP_SPEED
export const CAMERA_PUT_AWAY_DURATION = PUT_AWAY_CLIP_DURATION / CAMERA_CLIP_SPEED

// Réglages de la pose de l'appareil dans les mains (mètres, repère de
// l'appareil : x vers la main gauche, y vers le haut, z vers l'objectif)
// Un peu plus grand que nature (14,7 cm) : les gants du personnage sont épais
const CAMERA_SCALE = 1.3
// Objectif vers l'avant, incliné vers le bas de cet angle (radians)
const CAMERA_TILT = 0.2
// Décalage de l'origine du modèle (sous le boîtier) par rapport au milieu
// des deux mains : le boîtier repose sur les paumes
const OFFSET = new THREE.Vector3(0, 0.0, 0.0)

// L'appareil doit-il être dans les mains, pour cette animation à ce temps ?
export function isCameraHeld(animation: AnimationName | null, time: number) {
  if (animation === 'takephoto') return time >= CAMERA_IN_HANDS_AT
  if (animation === 'putawaycamera') return time < CAMERA_PUT_AWAY_AT
  return false
}

type HandBones = { left: THREE.Object3D; right: THREE.Object3D; head: THREE.Object3D }
const bonesCache = new WeakMap<THREE.Object3D, HandBones | null>()

function findBones(model: THREE.Object3D) {
  if (!bonesCache.has(model)) {
    // Articulation du majeur (milieu de la paume côté doigts) plutôt que le
    // poignet : c'est là que se tient l'objet
    const left = model.getObjectByName('mixamorigLeftHandMiddle1')
    const right = model.getObjectByName('mixamorigRightHandMiddle1')
    const head = model.getObjectByName('mixamorigHead')
    bonesCache.set(model, left && right && head ? { left, right, head } : null)
  }
  return bonesCache.get(model) ?? null
}

// Objets réutilisés à chaque image
const leftPos = new THREE.Vector3()
const rightPos = new THREE.Vector3()
const headPos = new THREE.Vector3()
const center = new THREE.Vector3()
const xAxis = new THREE.Vector3()
const yAxis = new THREE.Vector3()
const zAxis = new THREE.Vector3()
const basis = new THREE.Matrix4()
const worldQuat = new THREE.Quaternion()
const parentQuat = new THREE.Quaternion()
const offset = new THREE.Vector3()

// Place l'appareil (target) entre les mains du modèle animé. L'appareil est
// un frère du modèle (même groupe parent, non mis à l'échelle) : on calcule
// sa pose dans le monde à partir des os, puis on la ramène dans le repère du
// parent. Caché = posé 50 m sous le sol plutôt que visible = false : il reste
// dessiné, donc son shader est compilé pendant l'écran de chargement.
export function placeHeldCamera(target: THREE.Object3D, model: THREE.Object3D, held: boolean) {
  const parent = target.parent
  const bones = findBones(model)
  if (!held || !parent || !bones) {
    target.position.set(0, -50, 0)
    return
  }
  bones.left.getWorldPosition(leftPos)
  bones.right.getWorldPosition(rightPos)
  bones.head.getWorldPosition(headPos)
  center.addVectors(leftPos, rightPos).multiplyScalar(0.5)

  // Largeur : de la main droite vers la main gauche
  xAxis.subVectors(leftPos, rightPos).normalize()
  // Objectif : vers l'avant du personnage (de la tête vers les mains, vu de
  // dessus), un peu incliné vers le bas ; le dos de l'appareil vers lui
  zAxis.subVectors(center, headPos).setY(0).normalize()
  zAxis.multiplyScalar(Math.cos(CAMERA_TILT)).setY(-Math.sin(CAMERA_TILT))
  zAxis.addScaledVector(xAxis, -zAxis.dot(xAxis)).normalize()
  yAxis.crossVectors(zAxis, xAxis)
  basis.makeBasis(xAxis, yAxis, zAxis)
  worldQuat.setFromRotationMatrix(basis)

  offset.copy(OFFSET).multiplyScalar(CAMERA_SCALE).applyQuaternion(worldQuat)
  center.add(offset)

  parent.updateWorldMatrix(true, false)
  target.position.copy(parent.worldToLocal(center))
  parent.getWorldQuaternion(parentQuat)
  target.quaternion.copy(parentQuat.invert().multiply(worldQuat))
  target.scale.setScalar(CAMERA_SCALE)
}

// À appeler dans le useFrame du personnage, APRÈS la mise à jour des
// animations (useAnimations les met à jour dans son propre useFrame, inscrit
// avant celui du composant) : l'appareil suit les mains de l'image en cours.
export function updateHeldCamera(
  target: THREE.Object3D | null,
  model: THREE.Object3D,
  actions: Record<string, THREE.AnimationAction | null>,
  animation: AnimationName | null,
) {
  if (!target) return
  const action = animation ? actions[animation] : null
  placeHeldCamera(target, model, isCameraHeld(animation, action?.time ?? 0))
}
