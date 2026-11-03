import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { FittedModel } from '../scene/FittedModel'
import { ModelBoundary } from '../scene/ModelBoundary'
import { fitModel } from '../scene/fitModel'
import { tileTexture } from '../scene/textureUtils'
import { DUCT_THEME } from '../scene/roomThemes'
import { registerInteractable } from '../interaction/interactionState'
import { registerDebugKey } from '../debug/debugKeys'
import { playGrate } from '../audio/soundManager'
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
        skin={DUCT_THEME.ceiling}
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
// Tubes de 4 cm de diamètre ; le collider a la même épaisseur
const TUBE_RADIUS = 0.02
const GRATE_THICKNESS = TUBE_RADIUS * 2
// Hauteurs des traverses horizontales
const CROSSBAR_HEIGHTS = [0.15, DUCT_HEIGHT / 2, DUCT_HEIGHT - 0.05]
const GRATE_RAISED_OFFSET = DUCT_HEIGHT + 0.05
const GRATE_RAISE_SPEED = 6
// Descente à vitesse constante (m/s), plus lente que la montée
const GRATE_LOWER_SPEED = 0.5
// La grille bloque le passage dès que son bas descend sous cette hauteur
// (un peu sous la tête d'un joueur accroupi, ~1,05 m)
const GRATE_BLOCKING_OFFSET = 1

// Acier rouillé (Metal041B, ambientCG, voir CREDITS.md). Métal "à moitié",
// comme les autres petits objets : un métal pur paraîtrait noir sans
// reflets.
const RUST_TEXTURES = [
  '/textures/grate/rusty_metal_color.jpg',
  '/textures/grate/rusty_metal_normal.jpg',
  '/textures/grate/rusty_metal_roughness.jpg',
]
// Taille (en mètres) d'une répétition de l'image le long d'un tube
const RUST_TILE_SIZE = 0.5

// Sur un cylindre, l'image fait le tour du tube (U) et court sur sa
// longueur (V) : un matériau par longueur de tube, pour garder la même
// échelle de rouille partout.
function useRustMaterial(length: number) {
  const [color, normal, roughness] = useTexture(RUST_TEXTURES)
  return useMemo(() => {
    const around = (2 * Math.PI * TUBE_RADIUS) / RUST_TILE_SIZE
    const along = length / RUST_TILE_SIZE
    return new THREE.MeshStandardMaterial({
      map: tileTexture(color, around, along),
      normalMap: tileTexture(normal, around, along, THREE.NoColorSpace),
      roughnessMap: tileTexture(roughness, around, along, THREE.NoColorSpace),
      metalness: 0.5,
    })
  }, [color, normal, roughness, length])
}

function Grate() {
  const verticalMaterial = useRustMaterial(DUCT_HEIGHT)
  const crossbarMaterial = useRustMaterial(DUCT_WIDTH)
  const groupRef = useRef<THREE.Group>(null)
  const colliderActive = useRef(false)
  const wasRaised = useRef(false)

  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return

    // Son à chaque changement (levée ou début de descente), quel que soit
    // le joueur qui tient la manivelle
    const raised = isGrateRaised()
    if (raised !== wasRaised.current) {
      wasRaised.current = raised
      playGrate()
    }

    if (raised) {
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

  // Tubes verticaux répartis sur la largeur, ceux du bord rentrés d'un
  // rayon pour ne pas traverser les parois du conduit
  const usableWidth = DUCT_WIDTH - TUBE_RADIUS * 2
  const barSpacing = usableWidth / GRATE_BARS
  return (
    <group position={[DUCT_ENTRY_X, FLOOR_Y, DUCT_Z]}>
      <group ref={groupRef}>
        {Array.from({ length: GRATE_BARS + 1 }, (_, i) => (
          <mesh
            key={`v${i}`}
            position={[0, DUCT_HEIGHT / 2, -usableWidth / 2 + i * barSpacing]}
            material={verticalMaterial}
          >
            <cylinderGeometry args={[TUBE_RADIUS, TUBE_RADIUS, DUCT_HEIGHT, 12]} />
          </mesh>
        ))}
        {/* Traverses : cylindres couchés le long de Z */}
        {CROSSBAR_HEIGHTS.map((y) => (
          <mesh key={`h${y}`} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={crossbarMaterial}>
            <cylinderGeometry args={[TUBE_RADIUS, TUBE_RADIUS, DUCT_WIDTH, 12]} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

// --- Manivelle ----------------------------------------------------------------

// Vanne à volant ("Valve Wheel 3D scan", grafi, voir CREDITS.md). Le scan
// était d'un seul bloc : le volant a été détaché du pied dans Blender
// (noeud "valve_wheel", origine sur son axe vertical) pour tourner seul.
const VALVE_PATH = '/models/props/valve.glb'
const WHEEL_NODE = 'valve_wheel'
const WHEEL_SPIN_SPEED = 4

function ValveModel() {
  const { scene } = useGLTF(VALVE_PATH)
  const model = useMemo(() => fitModel(scene, { height: WINCH_POST_HEIGHT }), [scene])
  const wheelRef = useRef<THREE.Object3D | null>(null)

  // Gardé dans une ref pour être tourné chaque frame hors du rendu React
  useEffect(() => {
    wheelRef.current = model.getObjectByName(WHEEL_NODE) ?? null
  }, [model])

  // Le volant tourne tant que la grille est levée : retour visuel pour les
  // deux joueurs (et pour celui qui tient, que l'action est bien prise).
  useFrame((_, delta) => {
    const wheel = wheelRef.current
    if (wheel && isGrateRaised()) wheel.rotation.y += WHEEL_SPIN_SPEED * delta
  })

  return <primitive object={model} />
}

function Winch() {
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
        label: 'Maintenir la vanne',
        onInteract: () => setLocalWinchHeld(true),
        onRelease: () => setLocalWinchHeld(false),
      }),
    [],
  )

  return (
    <group position={[WINCH_X, FLOOR_Y, WINCH_Z]}>
      <ModelBoundary name={VALVE_PATH}>
        <ValveModel />
      </ModelBoundary>
    </group>
  )
}

// --- Levier (côté salle B) ----------------------------------------------------

const LEVER_UP_ANGLE = 0
const LEVER_DOWN_ANGLE = Math.PI
const LEVER_SPEED = 8
// Coffret électrique ("Power Box 01", Poly Haven, voir CREDITS.md) qui
// porte le levier : 0,5 m de haut, ~11 cm d'épaisseur
const LEVER_BOX_PATH = '/models/props/power_box.glb'
const LEVER_BOX_HEIGHT = 0.5
const LEVER_BOX_DEPTH = 0.11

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
      {/* Coffret fixé au mur, porte face à la salle B (vers -X) */}
      <group position={[-LEVER_BOX_DEPTH / 2, -LEVER_BOX_HEIGHT / 2, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <FittedModel path={LEVER_BOX_PATH} height={LEVER_BOX_HEIGHT} />
      </group>
      {/* Poignée : pivote autour de l'axe Z, du haut (fermé) vers le bas */}
      <group ref={pivotRef} position={[-LEVER_BOX_DEPTH - 0.03, 0, 0]}>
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
