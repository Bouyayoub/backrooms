import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { registerInteractable } from '../interaction/interactionState'
import { registerDebugKey } from '../debug/debugKeys'
import { SinkingDoor } from './SinkingDoor'
import { WallLintel } from './WallLintel'
import { LowPassage } from './LowPassage'
import {
  isGhostWinchHeld,
  isGrateRaised,
  isVentDoorOpen,
  openVentDoor,
  setGhostWinchHeld,
  setLocalWinchHeld,
  subscribeVent,
} from './ventState'
import {
  VENT_DOOR_X,
  VENT_DOOR_EXIT_X,
  VENT_DOOR_Z,
  VENT_DOOR_WIDTH,
  VENT_DOOR_HEIGHT,
  DUCT_Z,
  DUCT_WIDTH,
  DUCT_HEIGHT,
  DUCT_CEILING_Y,
  DUCT_ENTRY_X,
  DUCT_EXIT_X,
  WINCH_X,
  WINCH_Z,
  WINCH_POST_SIZE,
  WINCH_POST_HEIGHT,
  WINCH_INTERACT_DISTANCE,
  LEVER_WALL_X,
  LEVER_Z,
  LEVER_Y,
  LEVER_INTERACT_DISTANCE,
} from './ventConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2

const metalMaterial = new THREE.MeshStandardMaterial({ color: '#4a4c4f', roughness: 0.5, metalness: 0.6 })
const darkMetalMaterial = new THREE.MeshStandardMaterial({ color: '#2b2c2e', roughness: 0.6, metalness: 0.5 })
const leverHandleMaterial = new THREE.MeshStandardMaterial({ color: '#8a1d16', roughness: 0.6 })

// --- Conduit ----------------------------------------------------------------
// Plafond bas (voir LowPassage) : on n'y entre qu'accroupi, et on ne peut
// pas s'y relever. Sans plafonnier : il reste sombre.

function Duct() {
  return (
    <>
      <LowPassage
        id="vent-duct-ceiling"
        minX={DUCT_EXIT_X}
        maxX={DUCT_ENTRY_X}
        z={DUCT_Z}
        width={DUCT_WIDTH}
        height={DUCT_HEIGHT}
      />
      {/* Mur plein au-dessus des deux bouches du conduit */}
      <WallLintel id="vent-duct-entry-lintel" x={DUCT_ENTRY_X} z={DUCT_Z} width={DUCT_WIDTH} bottomY={DUCT_CEILING_Y} />
      <WallLintel id="vent-duct-exit-lintel" x={DUCT_EXIT_X} z={DUCT_Z} width={DUCT_WIDTH} bottomY={DUCT_CEILING_Y} />
    </>
  )
}

// --- Grille -----------------------------------------------------------------
// Dans l'épaisseur du mur, à l'entrée du conduit. Levée, elle remonte vite
// dans le linteau (caché) ; relâchée, elle redescend lentement, ce qui
// laisse un court délai pour finir de passer. Un joueur pris dessous est
// repoussé d'un côté (voir colliders, sortie forcée).

const GRATE_BARS = 6
const GRATE_BAR_SIZE = 0.035
const GRATE_THICKNESS = 0.04
const GRATE_RAISED_OFFSET = DUCT_HEIGHT + 0.05
const GRATE_RAISE_SPEED = 6
// Descente à vitesse constante (m/s), plus lente que la montée
const GRATE_LOWER_SPEED = 0.5
// La grille bloque le passage dès que son bas descend sous cette hauteur
// (un peu sous la tête d'un joueur accroupi, ~1,05 m)
const GRATE_BLOCKING_OFFSET = 1

function Grate() {
  const groupRef = useRef<THREE.Group>(null)
  const colliderActive = useRef(false)

  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return

    if (isGrateRaised()) {
      group.position.y = THREE.MathUtils.damp(group.position.y, GRATE_RAISED_OFFSET, GRATE_RAISE_SPEED, delta)
    } else {
      group.position.y = Math.max(0, group.position.y - GRATE_LOWER_SPEED * delta)
    }

    // Le collider suit la position de la grille (simple ajout/retrait dans
    // le registre, rien à recompiler) : elle bloque dès qu'elle est assez
    // basse, pas seulement une fois au sol.
    const blocking = group.position.y < GRATE_BLOCKING_OFFSET
    if (blocking && !colliderActive.current) {
      setCollider('vent-grate', {
        minX: DUCT_ENTRY_X - GRATE_THICKNESS / 2,
        maxX: DUCT_ENTRY_X + GRATE_THICKNESS / 2,
        minZ: DUCT_Z - DUCT_WIDTH / 2,
        maxZ: DUCT_Z + DUCT_WIDTH / 2,
      })
      colliderActive.current = true
    } else if (!blocking && colliderActive.current) {
      removeCollider('vent-grate')
      colliderActive.current = false
    }
  })

  useEffect(() => () => removeCollider('vent-grate'), [])

  const barSpacing = DUCT_WIDTH / GRATE_BARS
  return (
    <group position={[DUCT_ENTRY_X, FLOOR_Y, DUCT_Z]}>
      <group ref={groupRef}>
        {Array.from({ length: GRATE_BARS + 1 }, (_, i) => (
          <mesh
            key={`v${i}`}
            position={[0, DUCT_HEIGHT / 2, -DUCT_WIDTH / 2 + i * barSpacing]}
            material={darkMetalMaterial}
          >
            <boxGeometry args={[GRATE_THICKNESS, DUCT_HEIGHT, GRATE_BAR_SIZE]} />
          </mesh>
        ))}
        {[0.15, DUCT_HEIGHT / 2, DUCT_HEIGHT - 0.05].map((y) => (
          <mesh key={`h${y}`} position={[0, y, 0]} material={darkMetalMaterial}>
            <boxGeometry args={[GRATE_THICKNESS, GRATE_BAR_SIZE, DUCT_WIDTH]} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

// --- Manivelle ----------------------------------------------------------------

const WHEEL_RADIUS = 0.22
const WHEEL_Y = FLOOR_Y + WINCH_POST_HEIGHT - 0.2
const WHEEL_SPIN_SPEED = 4

function Winch() {
  const wheelRef = useRef<THREE.Group>(null)

  useEffect(() => {
    const half = WINCH_POST_SIZE / 2
    setCollider('vent-winch-post', {
      minX: WINCH_X - half,
      maxX: WINCH_X + half,
      minZ: WINCH_Z - half,
      maxZ: WINCH_Z + half,
      topY: FLOOR_Y + WINCH_POST_HEIGHT,
    })
    return () => removeCollider('vent-winch-post')
  }, [])

  useEffect(
    () =>
      registerInteractable({
        id: 'vent-winch',
        x: WINCH_X,
        z: WINCH_Z,
        maxDistance: WINCH_INTERACT_DISTANCE,
        label: 'Maintenir la manivelle',
        onInteract: () => setLocalWinchHeld(true),
        onRelease: () => setLocalWinchHeld(false),
      }),
    [],
  )

  // La roue tourne tant que la grille est levée : retour visuel pour les
  // deux joueurs (et pour celui qui tient, que l'action est bien prise).
  useFrame((_, delta) => {
    const wheel = wheelRef.current
    if (wheel && isGrateRaised()) wheel.rotation.x += WHEEL_SPIN_SPEED * delta
  })

  return (
    <>
      <mesh position={[WINCH_X, FLOOR_Y + WINCH_POST_HEIGHT / 2, WINCH_Z]} material={metalMaterial} castShadow receiveShadow>
        <boxGeometry args={[WINCH_POST_SIZE, WINCH_POST_HEIGHT, WINCH_POST_SIZE]} />
      </mesh>
      {/* Roue sur la face côté salle (est), tournée vers la grille à l'ouest */}
      <group ref={wheelRef} position={[WINCH_X + WINCH_POST_SIZE / 2 + 0.03, WHEEL_Y, WINCH_Z]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={darkMetalMaterial}>
          <cylinderGeometry args={[WHEEL_RADIUS, WHEEL_RADIUS, 0.04, 24]} />
        </mesh>
        {/* Poignée excentrée, pour voir la roue tourner */}
        <mesh position={[0.06, WHEEL_RADIUS - 0.05, 0]} material={leverHandleMaterial}>
          <boxGeometry args={[0.1, 0.05, 0.05]} />
        </mesh>
      </group>
    </>
  )
}

// --- Levier (côté salle B) ----------------------------------------------------

const LEVER_UP_ANGLE = 0
const LEVER_DOWN_ANGLE = Math.PI
const LEVER_SPEED = 8

function Lever() {
  const open = useSyncExternalStore(subscribeVent, isVentDoorOpen)
  const pivotRef = useRef<THREE.Group>(null)

  // Interaction ponctuelle (pas de maintien) ; retirée une fois la porte
  // ouverte, il n'y a plus rien à faire avec ce levier.
  useEffect(() => {
    if (open) return
    return registerInteractable({
      id: 'vent-lever',
      x: LEVER_WALL_X - 0.1,
      z: LEVER_Z,
      maxDistance: LEVER_INTERACT_DISTANCE,
      label: 'Abaisser le levier',
      onInteract: openVentDoor,
    })
  }, [open])

  useFrame((_, delta) => {
    const pivot = pivotRef.current
    if (!pivot) return
    pivot.rotation.z = THREE.MathUtils.damp(
      pivot.rotation.z,
      open ? LEVER_DOWN_ANGLE : LEVER_UP_ANGLE,
      LEVER_SPEED,
      delta,
    )
  })

  return (
    <group position={[LEVER_WALL_X, LEVER_Y, LEVER_Z]}>
      {/* Plaque fixée au mur, face à la salle B (vers -X) */}
      <mesh position={[-0.025, 0, 0]} material={metalMaterial}>
        <boxGeometry args={[0.05, 0.45, 0.25]} />
      </mesh>
      {/* Poignée : pivote autour de l'axe Z, du haut (fermé) vers le bas */}
      <group ref={pivotRef} position={[-0.08, 0, 0]}>
        <mesh position={[0, 0.18, 0]} material={leverHandleMaterial}>
          <boxGeometry args={[0.05, 0.36, 0.05]} />
        </mesh>
      </group>
    </group>
  )
}

// --- Porte ----------------------------------------------------------------------

// Couloir bas et sombre (sans plafonnier) : plafond à la hauteur de la
// porte sur toute sa longueur, comme un linteau continu.
function VentDoor() {
  const open = useSyncExternalStore(subscribeVent, isVentDoorOpen)
  return (
    <>
      <LowPassage
        id="vent-door-corridor-ceiling"
        minX={VENT_DOOR_EXIT_X}
        maxX={VENT_DOOR_X}
        z={VENT_DOOR_Z}
        width={VENT_DOOR_WIDTH}
        height={VENT_DOOR_HEIGHT}
      />
      <SinkingDoor
        id="vent-door"
        x={VENT_DOOR_X}
        z={VENT_DOOR_Z}
        width={VENT_DOOR_WIDTH}
        height={VENT_DOOR_HEIGHT}
        open={open}
      />
      {/* Encadrement de la sortie du couloir côté salle B */}
      <WallLintel
        id="vent-door-exit-lintel"
        x={VENT_DOOR_EXIT_X}
        z={VENT_DOOR_Z}
        width={VENT_DOOR_WIDTH}
        bottomY={FLOOR_Y + VENT_DOOR_HEIGHT}
      />
    </>
  )
}

export function VentPuzzle() {
  return (
    <>
      <Duct />
      <Grate />
      <Winch />
      <Lever />
      <VentDoor />
    </>
  )
}

// Debug énigme 3 : un joueur fantôme tient la manivelle (grille levée). En
// solo : appuyer sur '"', traverser le conduit accroupi, abaisser le levier.
registerDebugKey('Digit3', 'Énigme 3 : fantôme sur la manivelle (on/off)', () => {
  const next = !isGhostWinchHeld()
  setGhostWinchHeld(next)
  console.log(`[debug] fantôme ${next ? 'posé sur' : 'retiré de'} la manivelle`)
})
