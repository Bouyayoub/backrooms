import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { registerInteractable } from '../interaction/interactionState'
import { registerRoomDebug } from '../debug/debugKeys'
import { setCollider, removeCollider } from '../scene/colliders'
import { playerPosition } from '../player/playerState'
import { CodeScreen } from './CodeScreen'
import { debugSolveLightsOut } from './lightsOutState'
import {
  debugSolveCircuit,
  DIRECTION_STEPS,
  getCircuitLayout,
  getTileRotation,
  isCircuitSolved,
  isTilePowered,
  rotateTile,
  subscribeCircuit,
  TILE_COUNT,
} from './circuitState'
import {
  BOX_HEIGHT,
  BOX_SIZE,
  FLOOR_Y,
  GRID_BASE_SIZE,
  GRID_CENTER,
  ROOM,
  rowZ,
  SCREEN_BOTTOM_Y,
  SCREEN_POSITION,
  SOURCE_BOX_X,
  TARGET_BOX_X,
  tileCenter,
  TILE_HEIGHT,
  TILE_SIZE,
  TILE_TOP_Y,
} from './circuitConfig'

// Énigme 5b, code-b-room : les dalles du circuit, les deux boîtiers et
// l'écran de la seconde moitié du code. Logique dans circuitState.
//
// Le câble alimenté brille par émission (pas de lumière ajoutée) : bleu
// électrique pendant la recherche, vert une fois le récepteur alimenté.

const POWER_COLOR = new THREE.Color('#49d6ff')
const SOLVED_COLOR = new THREE.Color('#5dff7a')
const POWER_INTENSITY = 1.8
// Vitesse de l'animation du quart de tour (fraction de l'écart par seconde)
const TURN_SPEED = 14

const CABLE_WIDTH = 0.12
const CABLE_HEIGHT = 0.03

const baseMaterial = new THREE.MeshLambertMaterial({ color: '#1c1c1a' })
const tileMaterial = new THREE.MeshStandardMaterial({ color: '#34342f', roughness: 0.75, metalness: 0.2 })
const boxMaterial = new THREE.MeshStandardMaterial({ color: '#5b5f55', roughness: 0.6, metalness: 0.5 })

// Câble éteint : cuivre terne. Chaque élément qui s'allume seul a sa copie.
function makeCableMaterial() {
  return new THREE.MeshStandardMaterial({ color: '#6b5640', roughness: 0.5, metalness: 0.6 })
}

function setPowered(material: THREE.MeshStandardMaterial, powered: boolean) {
  material.emissive.copy(isCircuitSolved() ? SOLVED_COLOR : POWER_COLOR)
  material.emissiveIntensity = powered ? POWER_INTENSITY : 0
}

// Matériau propre au composant, libéré au démontage. Modifié uniquement via
// la ref (dans useFrame), comme le veut le linter.
function useOwnedMaterial(create: () => THREE.MeshStandardMaterial) {
  const [material] = useState(create)
  useEffect(() => () => material.dispose(), [material])
  const ref = useRef(material)
  return { material, ref }
}

// --- Dalle ------------------------------------------------------------------------

function Tile({ index }: { index: number }) {
  const solved = useSyncExternalStore(subscribeCircuit, isCircuitSolved)
  // La disposition change si l'on rejoint la partie de l'hôte
  const layout = useSyncExternalStore(subscribeCircuit, getCircuitLayout)
  const mask = layout.masks[index]
  const { x, z } = tileCenter(index)
  const { material, ref } = useOwnedMaterial(makeCableMaterial)
  const cableRef = useRef<THREE.Group>(null)

  // Angle affiché : rattrape en douceur le nombre de quarts de tour (y
  // compris au lancement, derrière l'écran de chargement). On compte les
  // tours cumulés pour que 3 → 0 tourne encore d'un cran dans le même sens
  // au lieu de revenir en arrière de trois.
  const turns = useRef({ logical: getTileRotation(index), total: getTileRotation(index) })

  useFrame((_, delta) => {
    const rotation = getTileRotation(index)
    const state = turns.current
    if (rotation !== state.logical) {
      state.total += (rotation - state.logical + 4) % 4
      state.logical = rotation
    }
    const group = cableRef.current
    if (group) {
      // Une rotation d'un cran (+X vers +Z) = -90° autour de Y dans Three.js
      const target = -state.total * (Math.PI / 2)
      group.rotation.y += (target - group.rotation.y) * Math.min(1, delta * TURN_SPEED)
    }
    setPowered(ref.current, isTilePowered(index))
  })

  // Visée dès qu'on se tient dessus ; plus rien à faire une fois résolu
  useEffect(() => {
    if (solved) return
    const half = TILE_SIZE / 2
    return registerInteractable({
      id: `circuit-tile-${index}`,
      x,
      z,
      maxDistance: 0,
      label: 'Tourner la dalle',
      area: { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half },
      onInteract: () => rotateTile(index),
    })
  }, [index, x, z, solved])

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, FLOOR_Y + 0.01 + TILE_HEIGHT / 2, 0]} material={tileMaterial} receiveShadow>
        <boxGeometry args={[TILE_SIZE, TILE_HEIGHT, TILE_SIZE]} />
      </mesh>
      <group ref={cableRef} position={[0, TILE_TOP_Y + CABLE_HEIGHT / 2, 0]}>
        {/* Moyeu central, puis un bout de câble vers chaque sortie */}
        <mesh material={material}>
          <boxGeometry args={[CABLE_WIDTH * 1.6, CABLE_HEIGHT * 1.4, CABLE_WIDTH * 1.6]} />
        </mesh>
        {DIRECTION_STEPS.map((step, d) =>
          mask & (1 << d) ? (
            <mesh key={d} position={[(step.dx * TILE_SIZE) / 4, 0, (step.dz * TILE_SIZE) / 4]} material={material}>
              <boxGeometry args={[step.dx ? TILE_SIZE / 2 : CABLE_WIDTH, CABLE_HEIGHT, step.dz ? TILE_SIZE / 2 : CABLE_WIDTH]} />
            </mesh>
          ) : null,
        )}
      </group>
    </group>
  )
}

// --- Boîtiers et câbles fixes -------------------------------------------------------

// Boîtier électrique posé au sol, avec un voyant sur le dessus
function JunctionBox({ id, x, z, isLit, litColor }: { id: string; x: number; z: number; isLit: () => boolean; litColor: string }) {
  const { material: lampMaterial, ref: lampRef } = useOwnedMaterial(
    () => new THREE.MeshStandardMaterial({ color: '#3a1512', emissive: new THREE.Color(litColor), emissiveIntensity: 0 }),
  )

  useFrame(() => {
    lampRef.current.emissiveIntensity = isLit() ? 2.5 : 0
  })

  useEffect(() => {
    const half = BOX_SIZE / 2
    setCollider(id, { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, topY: FLOOR_Y + BOX_HEIGHT })
    return () => removeCollider(id)
  }, [id, x, z])

  return (
    <group position={[x, FLOOR_Y, z]}>
      <mesh position={[0, BOX_HEIGHT / 2, 0]} material={boxMaterial} castShadow receiveShadow>
        <boxGeometry args={[BOX_SIZE, BOX_HEIGHT, BOX_SIZE]} />
      </mesh>
      <mesh position={[0, BOX_HEIGHT + 0.03, 0]} material={lampMaterial}>
        <cylinderGeometry args={[0.07, 0.07, 0.06, 16]} />
      </mesh>
    </group>
  )
}

// `onWall` : câble plaqué contre le mur est (plat en X) au lieu de posé au sol
type Segment = { from: [number, number, number]; to: [number, number, number]; onWall?: boolean }

// Câble droit entre deux points alignés sur un axe (boîte étirée le long
// de cet axe, de la section du câble dans les deux autres)
function CableSegment({ from, to, onWall, material }: Segment & { material: THREE.Material }) {
  const size: [number, number, number] = [
    Math.abs(to[0] - from[0]) || (onWall ? CABLE_HEIGHT : CABLE_WIDTH),
    Math.abs(to[1] - from[1]) || (onWall ? CABLE_WIDTH : CABLE_HEIGHT),
    Math.abs(to[2] - from[2]) || CABLE_WIDTH,
  ]
  return (
    <mesh position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]} material={material}>
      <boxGeometry args={size} />
    </mesh>
  )
}

function FixedCables({ segments, isPowered }: { segments: Segment[]; isPowered: () => boolean }) {
  const { material, ref } = useOwnedMaterial(makeCableMaterial)
  useFrame(() => setPowered(ref.current, isPowered()))
  return (
    <>
      {segments.map((segment, i) => (
        <CableSegment key={i} {...segment} material={material} />
      ))}
    </>
  )
}

function Terminals() {
  const layout = useSyncExternalStore(subscribeCircuit, getCircuitLayout)
  const sourceZ = rowZ(layout.sourceRow)
  const targetZ = rowZ(layout.targetRow)
  const cableY = TILE_TOP_Y + CABLE_HEIGHT / 2
  const floorCableY = FLOOR_Y + CABLE_HEIGHT / 2
  const half = TILE_SIZE / 2
  const firstX = tileCenter(0).x - half
  const lastX = tileCenter(TILE_COUNT - 1).x + half
  // Câble du mur : remonte le long du mur jusque sous l'écran, rejoint son
  // axe, puis entre dans son boîtier
  const wallX = ROOM.maxX - CABLE_HEIGHT / 2
  const joinY = SCREEN_BOTTOM_Y - 0.25

  const sourceCables: Segment[] = [{ from: [SOURCE_BOX_X + BOX_SIZE / 2, cableY, sourceZ], to: [firstX, cableY, sourceZ] }]
  const targetCables: Segment[] = [
    { from: [lastX, cableY, targetZ], to: [TARGET_BOX_X - BOX_SIZE / 2, cableY, targetZ] },
    { from: [TARGET_BOX_X + BOX_SIZE / 2, floorCableY, targetZ], to: [wallX, floorCableY, targetZ] },
    { from: [wallX, FLOOR_Y, targetZ], to: [wallX, joinY, targetZ], onWall: true },
    { from: [wallX, joinY, targetZ], to: [wallX, joinY, SCREEN_POSITION.z], onWall: true },
    { from: [wallX, joinY, SCREEN_POSITION.z], to: [wallX, SCREEN_BOTTOM_Y, SCREEN_POSITION.z], onWall: true },
  ]

  return (
    <>
      <JunctionBox id="circuit-source" x={SOURCE_BOX_X} z={sourceZ} isLit={() => true} litColor="#ffc24a" />
      <JunctionBox id="circuit-target" x={TARGET_BOX_X} z={targetZ} isLit={isCircuitSolved} litColor="#5dff7a" />
      <FixedCables segments={sourceCables} isPowered={() => true} />
      <FixedCables segments={targetCables} isPowered={isCircuitSolved} />
    </>
  )
}

export function CircuitPuzzle() {
  const solved = useSyncExternalStore(subscribeCircuit, isCircuitSolved)

  return (
    <>
      {/* Socle sombre sous la grille : fait ressortir les joints entre dalles */}
      <mesh position={[GRID_CENTER.x, FLOOR_Y + 0.005, GRID_CENTER.z]} material={baseMaterial} receiveShadow>
        <boxGeometry args={[GRID_BASE_SIZE, 0.01, GRID_BASE_SIZE]} />
      </mesh>
      {Array.from({ length: TILE_COUNT }, (_, index) => (
        <Tile key={index} index={index} />
      ))}
      <Terminals />
      <CodeScreen
        part="b"
        position={[SCREEN_POSITION.x, SCREEN_POSITION.y, SCREEN_POSITION.z]}
        yaw={-Math.PI / 2}
        revealed={solved}
      />
    </>
  )
}

// Debug énigme 5 : résout le casse-tête de la salle de code où l'on se
// trouve (circuit dans la code-b-room, Lights Out sinon). Solutions et code
// affichés dans la console au lancement.
registerRoomDebug(['neon-end-room', 'code-b-room'], 'A', 'Salle de code (énigme 5) : résoudre le casse-tête de la salle', () => {
  const inCodeB =
    playerPosition.x >= ROOM.minX && playerPosition.x <= ROOM.maxX && playerPosition.z >= ROOM.minZ && playerPosition.z <= ROOM.maxZ
  if (inCodeB) {
    debugSolveCircuit()
    console.log('[debug] circuit résolu')
  } else {
    debugSolveLightsOut()
    console.log('[debug] Lights Out résolu')
  }
})
