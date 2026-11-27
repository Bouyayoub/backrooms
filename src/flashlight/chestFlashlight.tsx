import { forwardRef, useCallback, useRef } from 'react'
import * as THREE from 'three'
import { FlashlightMesh } from './FlashlightModel'

// LAMPE ACCROCHÉE À LA POITRINE du personnage (bretelle gauche), comme une
// lampe de sécurité : les animations (marche, course...) balancent les
// mains, une lampe tenue à la main ferait danser le faisceau. Sur la
// poitrine, elle suit le corps et vise où le joueur regarde.
//
// Même principe que l'appareil photo (heldCameraPose) : le modèle est un
// frère du personnage, placé à chaque image d'après les os. La position de
// sa vitre et la direction du faisceau sont publiées (ChestBeam) pour la
// vraie lumière (FlashlightRig).

export type ChestBeam = {
  // Vitre de la lampe, dans le monde
  lens: THREE.Vector3
  // Direction du faisceau (unitaire), écrite par FlashlightRig
  dir: THREE.Vector3
  // La position de la vitre a été calculée (personnage présent)
  placed: boolean
  // Intensité actuelle de la vraie lumière (0 = éteinte), écrite par
  // FlashlightRig : sert aux effets éclairés « à la main » (fumée)
  intensity: number
}
export const localBeam: ChestBeam = { lens: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), placed: false, intensity: 0 }
export const remoteBeam: ChestBeam = { lens: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), placed: false, intensity: 0 }
// Mode tournage : direction imposée de sa propre lampe (personnage vu de
// l'extérieur : elle suit son corps, pas le regard de la caméra)
export const localBeamAim = { active: false, dir: new THREE.Vector3(0, 0, -1) }

// Position sur la poitrine, dans le repère du torse (mètres) : vers
// l'avant, vers le haut, vers la gauche du personnage
const FORWARD = 0.2
const UP = 0.1
const LEFT = 0.11

type Bones = { spine: THREE.Object3D; left: THREE.Object3D; right: THREE.Object3D }
const bonesCache = new WeakMap<THREE.Object3D, Bones | null>()
function findBones(model: THREE.Object3D) {
  if (!bonesCache.has(model)) {
    const spine = model.getObjectByName('mixamorigSpine2')
    const left = model.getObjectByName('mixamorigLeftShoulder')
    const right = model.getObjectByName('mixamorigRightShoulder')
    bonesCache.set(model, spine && left && right ? { spine, left, right } : null)
  }
  return bonesCache.get(model) ?? null
}

const spinePos = new THREE.Vector3()
const leftPos = new THREE.Vector3()
const rightPos = new THREE.Vector3()
const side = new THREE.Vector3()
const forward = new THREE.Vector3()
const UP_AXIS = new THREE.Vector3(0, 1, 0)
const BEAM_AXIS = new THREE.Vector3(0, 0, 1)
const worldQuat = new THREE.Quaternion()
const parentQuat = new THREE.Quaternion()

// Place la lampe (target) sur la poitrine du modèle animé ; `shown` false :
// rangée 50 m sous le sol (toujours dessinée, donc compilée au chargement)
export function placeChestFlashlight(target: THREE.Object3D | null, model: THREE.Object3D, shown: boolean, beam: ChestBeam) {
  if (!target) return
  const parent = target.parent
  const bones = findBones(model)
  if (!parent || !bones) {
    beam.placed = false
    target.position.set(0, -50, 0)
    return
  }
  bones.spine.getWorldPosition(spinePos)
  bones.left.getWorldPosition(leftPos)
  bones.right.getWorldPosition(rightPos)
  // Vers la droite du personnage (de l'épaule gauche à la droite), à plat
  side.subVectors(rightPos, leftPos).setY(0).normalize()
  // Avant du personnage : haut × droite
  forward.crossVectors(UP_AXIS, side).normalize()
  beam.lens
    .copy(spinePos)
    .addScaledVector(forward, FORWARD)
    .addScaledVector(UP_AXIS, UP)
    .addScaledVector(side, -LEFT)
  beam.placed = true

  if (!shown) {
    target.position.set(0, -50, 0)
    return
  }
  // Orientée dans l'axe du faisceau (le dernier calculé)
  worldQuat.setFromUnitVectors(BEAM_AXIS, beam.dir)
  parent.updateWorldMatrix(true, false)
  target.position.copy(parent.worldToLocal(leftPos.copy(beam.lens)))
  parent.getWorldQuaternion(parentQuat)
  target.quaternion.copy(parentQuat.invert().multiply(worldQuat))
}

// Le modèle sur la poitrine, avec l'éclat de sa vitre réglé par l'appelant
export const ChestFlashlightMesh = forwardRef<
  THREE.Group,
  { onMaterial: (material: THREE.MeshStandardMaterial) => void }
>(function ChestFlashlightMesh({ onMaterial }, ref) {
  return <FlashlightMesh ref={ref} position={[0, -50, 0]} onMaterial={onMaterial} />
})

// Raccourci pour CharacterModel / RemotePlayer : la ref du modèle et son
// matériau (vitre)
export function useChestFlashlight() {
  const ref = useRef<THREE.Group>(null)
  const material = useRef<THREE.MeshStandardMaterial | null>(null)
  const onMaterial = useCallback((m: THREE.MeshStandardMaterial) => {
    material.current = m
  }, [])
  return { ref, material, onMaterial }
}
