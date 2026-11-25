import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { playerPosition } from '../player/playerState'
import { getLastShotTime } from './photoState'

const FLASH_DURATION = 0.45 // secondes
const FLASH_PEAK_INTENSITY = 120
// Comme le flash automatique d'un vrai appareil : pleine puissance si ce
// qu'on vise est à FULL_DISTANCE m ou plus, et d'autant moins qu'il est
// proche (la lumière reçue augmente avec le carré), sinon tout sort blanc
const FULL_DISTANCE = 6.5
const MIN_POWER = 0.035
// Ce qu'on vise : quelques rayons dans le cadre (écran de -1 à +1)
const AIM_POINTS = [
  [0, 0],
  [0.25, 0],
  [-0.25, 0],
  [0, 0.25],
  [0, -0.25],
].map(([x, y]) => new THREE.Vector2(x, y))

const raycaster = new THREE.Raycaster()

// Distance moyenne de ce qui est visé (les deux plus proches points)
function aimDistance(camera: THREE.Camera, scene: THREE.Scene) {
  const targets: THREE.Object3D[] = []
  scene.traverseVisible((object) => {
    if ((object as THREE.Mesh).isMesh) targets.push(object)
  })
  const distances = AIM_POINTS.map((point) => {
    raycaster.setFromCamera(point, camera)
    raycaster.far = FULL_DISTANCE
    return raycaster.intersectObjects(targets, false).find((hit) => hit.distance > 0.3)?.distance ?? FULL_DISTANCE
  }).sort((a, b) => a - b)
  return (distances[0] + distances[1]) / 2
}

// Lumière qui part du joueur au moment de la photo. Elle existe en
// permanence (intensité 0 hors flash) : ajouter/retirer une lumière en plein
// jeu obligerait Three.js à recompiler tous les matériaux, d'où un à-coup.
export function CameraFlash() {
  const lightRef = useRef<THREE.PointLight>(null)
  const get = useThree((state) => state.get)
  const shot = useRef(-Infinity)
  const power = useRef(1)

  useFrame(() => {
    const light = lightRef.current
    if (!light) return

    if (getLastShotTime() !== shot.current) {
      shot.current = getLastShotTime()
      if (Number.isFinite(shot.current)) {
        const { camera, scene } = get()
        power.current = Math.max(MIN_POWER, (aimDistance(camera, scene) / FULL_DISTANCE) ** 2)
      }
    }

    const elapsed = (performance.now() - getLastShotTime()) / 1000
    const remaining = Math.max(0, 1 - elapsed / FLASH_DURATION)
    // Élevé au carré : éclat brutal puis extinction rapide, plus proche d'un vrai flash
    light.intensity = FLASH_PEAK_INTENSITY * power.current * remaining * remaining
    light.position.copy(playerPosition)
  })

  return <pointLight ref={lightRef} color="#fff6e0" intensity={0} distance={20} decay={2} />
}
