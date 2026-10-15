import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { registerInteractable } from '../interaction/interactionState'
import { registerDebugKey } from '../debug/debugKeys'
import { CodeScreen } from './CodeScreen'
import {
  debugSolveLightsOut,
  isLightsOutSolved,
  isTileLit,
  pressTile,
  subscribeLightsOut,
  TILE_COUNT,
} from './lightsOutState'
import { FLOOR_Y, GRID_BASE_SIZE, GRID_CENTER, SCREEN_POSITION, TILES, TILE_HEIGHT, TILE_SIZE } from './lightsOutConfig'

// Énigme 5a, salle C : les dalles du "Lights Out" et l'écran de la première
// moitié du code. Logique dans lightsOutState.
//
// Une dalle allumée brille par émission de son propre matériau (pas de
// lumière ajoutée, voir les règles d'éclairage) : jaune pendant la
// recherche, verte une fois la grille résolue.

const LIT_COLOR = new THREE.Color('#ffc24a')
const SOLVED_COLOR = new THREE.Color('#5dff7a')
const LIT_INTENSITY = 1.4

const baseMaterial = new THREE.MeshLambertMaterial({ color: '#1c1c1a' })

function Tile({ index }: { index: number }) {
  const solved = useSyncExternalStore(subscribeLightsOut, isLightsOutSolved)
  const { x, z } = TILES[index]
  const meshRef = useRef<THREE.Mesh>(null)

  // Un matériau par dalle (même type pour toutes : un seul shader compilé)
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#3a3a36', roughness: 0.7, metalness: 0.2 }),
    [],
  )
  useEffect(() => () => material.dispose(), [material])

  useFrame(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const current = mesh.material as THREE.MeshStandardMaterial
    current.emissive.copy(isLightsOutSolved() ? SOLVED_COLOR : LIT_COLOR)
    current.emissiveIntensity = isTileLit(index) ? LIT_INTENSITY : 0
  })

  // Visée dès qu'on se tient dessus ; plus rien à faire une fois résolu
  useEffect(() => {
    if (solved) return
    const half = TILE_SIZE / 2
    return registerInteractable({
      id: `lights-out-tile-${index}`,
      x,
      z,
      maxDistance: 0,
      label: 'Activer la dalle',
      area: { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half },
      onInteract: () => pressTile(index),
    })
  }, [index, x, z, solved])

  return (
    <mesh ref={meshRef} position={[x, FLOOR_Y + TILE_HEIGHT / 2 + 0.01, z]} material={material} receiveShadow>
      <boxGeometry args={[TILE_SIZE, TILE_HEIGHT, TILE_SIZE]} />
    </mesh>
  )
}

export function LightsOutPuzzle() {
  const solved = useSyncExternalStore(subscribeLightsOut, isLightsOutSolved)

  return (
    <>
      {/* Socle sombre sous la grille : fait ressortir les joints entre dalles */}
      <mesh position={[GRID_CENTER.x, FLOOR_Y + 0.005, GRID_CENTER.z]} material={baseMaterial} receiveShadow>
        <boxGeometry args={[GRID_BASE_SIZE, 0.01, GRID_BASE_SIZE]} />
      </mesh>
      {Array.from({ length: TILE_COUNT }, (_, index) => (
        <Tile key={index} index={index} />
      ))}
      <CodeScreen
        part="a"
        position={[SCREEN_POSITION.x, SCREEN_POSITION.y, SCREEN_POSITION.z]}
        yaw={Math.PI / 2}
        revealed={solved}
      />
    </>
  )
}

// Debug énigme 5 : résout le casse-tête (la solution et le code sont aussi
// affichés dans la console au lancement)
registerDebugKey('Digit5', 'Énigme 5 : résoudre le Lights Out (salle C)', () => {
  debugSolveLightsOut()
  console.log('[debug] Lights Out résolu')
})
