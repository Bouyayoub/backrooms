import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { tileTexture } from '../scene/textureUtils'
import { setCollider, removeCollider, setAirborneCollider, removeAirborneCollider } from '../scene/colliders'
import { registerInteractable } from '../interaction/interactionState'
import { playerPosition } from '../player/playerState'
import { registerDebugKey } from '../debug/debugKeys'
import {
  getGhostButton,
  getSyncProgress,
  isSyncButtonHeld,
  isSyncPassageOpen,
  setGhostButton,
  setLocalButtonHeld,
  subscribeSyncButtons,
  updateSyncProgress,
  type SyncButtonId,
} from './syncButtonsState'
import {
  SYNC_DOOR_X,
  SYNC_DOOR_Z,
  SYNC_DOOR_WIDTH,
  SYNC_DOOR_HEIGHT,
  SYNC_PEDESTALS,
  PEDESTAL_SIZE,
  PEDESTAL_HEIGHT,
  PEDESTAL_INTERACT_DISTANCE,
} from './syncButtonsConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2

// Couleurs des voyants. Ce sont des MeshBasicMaterial (qui brillent seuls,
// sans vraie lumière, voir les règles d'éclairage) dont on change juste la
// couleur : changer de matériau forcerait une compilation de shader.
const BUTTON_OFF = new THREE.Color('#5a1410')
const BUTTON_ON = new THREE.Color('#ff3b2f')
const LAMP_OFF = new THREE.Color('#1e2a1e')
const LAMP_ON = new THREE.Color('#5dff6a')

const pedestalMaterial = new THREE.MeshStandardMaterial({ color: '#4a4a48', roughness: 0.7, metalness: 0.4 })
const panelMaterial = new THREE.MeshStandardMaterial({ color: '#202020', roughness: 0.8 })
const doorMaterial = new THREE.MeshStandardMaterial({ color: '#5c5f63', roughness: 0.5, metalness: 0.6 })
// Dessous du linteau : même couleur unie que les rebords du mur du sas
// (DividerWall), les faces avant/arrière portent le papier peint.
const lintelEdgeMaterial = new THREE.MeshLambertMaterial({ color: '#7a6b45' })
const WALL_TILE_SIZE = 2

// --- Pupitres ---------------------------------------------------------------

function Pedestal({ id, x, z }: { id: SyncButtonId; x: number; z: number }) {
  const buttonMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: BUTTON_OFF.clone(), toneMapped: false }),
    [],
  )

  useEffect(() => {
    const colliderId = `sync-pedestal-${id}`
    const half = PEDESTAL_SIZE / 2
    setCollider(colliderId, { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half })
    return () => removeCollider(colliderId)
  }, [id, x, z])

  // Bouton à maintenir : E enfoncé = tenu, E relâché (ou joueur qui ne vise
  // plus le pupitre) = lâché.
  useEffect(
    () =>
      registerInteractable({
        id: `sync-button-${id}`,
        x,
        z,
        maxDistance: PEDESTAL_INTERACT_DISTANCE,
        label: 'Maintenir le bouton',
        onInteract: () => setLocalButtonHeld(id, true),
        onRelease: () => setLocalButtonHeld(id, false),
      }),
    [id, x, z],
  )

  // Le bouton s'allume tant que quelqu'un le tient (soi, l'autre joueur ou
  // le fantôme de debug).
  useFrame(() => {
    buttonMaterial.color.copy(isSyncButtonHeld(id) ? BUTTON_ON : BUTTON_OFF)
  })

  return (
    <group position={[x, FLOOR_Y, z]}>
      <mesh position={[0, PEDESTAL_HEIGHT / 2, 0]} material={pedestalMaterial} castShadow receiveShadow>
        <boxGeometry args={[PEDESTAL_SIZE, PEDESTAL_HEIGHT, PEDESTAL_SIZE]} />
      </mesh>
      <mesh position={[0, PEDESTAL_HEIGHT + 0.025, 0]} material={buttonMaterial}>
        <cylinderGeometry args={[0.09, 0.09, 0.05, 20]} />
      </mesh>
    </group>
  )
}

// --- Panneau témoin au-dessus de la porte -----------------------------------
// Visible depuis les deux pupitres : un voyant par bouton (même côté que
// son pupitre) et une barre qui se remplit pendant les HOLD_DURATION
// secondes de maintien commun. C'est le seul moyen pour chaque joueur de
// savoir que l'autre tient son bouton.

const PANEL_WIDTH = 1.6
const PANEL_HEIGHT = 0.5
const PANEL_CENTER_Y = FLOOR_Y + SYNC_DOOR_HEIGHT + 0.4
const BAR_WIDTH = 1.3
// Collé à la face du mur côté salle (mur épais : sa face est à une
// demi-épaisseur de la frontière SYNC_DOOR_X, la salle est à l'ouest)
const PANEL_X = SYNC_DOOR_X - WALL_THICKNESS / 2 - 0.02

function IndicatorPanel() {
  const lampMaterials = useMemo(
    () => ({
      left: new THREE.MeshBasicMaterial({ color: LAMP_OFF.clone(), toneMapped: false }),
      right: new THREE.MeshBasicMaterial({ color: LAMP_OFF.clone(), toneMapped: false }),
    }),
    [],
  )
  const barMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: LAMP_ON.clone(), toneMapped: false }),
    [],
  )
  const barRef = useRef<THREE.Mesh>(null)

  // La progression est calculée ici, chaque frame (composant monté une
  // seule fois), puis affichée sans passer par React (pas de re-render).
  useFrame((_, delta) => {
    updateSyncProgress(delta)
    lampMaterials.left.color.copy(isSyncButtonHeld('left') ? LAMP_ON : LAMP_OFF)
    lampMaterials.right.color.copy(isSyncButtonHeld('right') ? LAMP_ON : LAMP_OFF)

    const bar = barRef.current
    if (!bar) return
    // La barre se remplit de gauche (côté -Z) à droite (côté +Z)
    const progress = Math.max(getSyncProgress(), 0.001)
    bar.scale.z = progress
    bar.position.z = SYNC_DOOR_Z - BAR_WIDTH / 2 + (BAR_WIDTH * progress) / 2
  })

  return (
    <group>
      <mesh position={[PANEL_X, PANEL_CENTER_Y, SYNC_DOOR_Z]} material={panelMaterial}>
        <boxGeometry args={[0.04, PANEL_HEIGHT, PANEL_WIDTH]} />
      </mesh>
      {/* Voyants : gauche = côté -Z, droite = côté +Z, comme les pupitres */}
      <mesh position={[PANEL_X - 0.03, PANEL_CENTER_Y + 0.09, SYNC_DOOR_Z - 0.5]} material={lampMaterials.left}>
        <boxGeometry args={[0.03, 0.16, 0.16]} />
      </mesh>
      <mesh position={[PANEL_X - 0.03, PANEL_CENTER_Y + 0.09, SYNC_DOOR_Z + 0.5]} material={lampMaterials.right}>
        <boxGeometry args={[0.03, 0.16, 0.16]} />
      </mesh>
      <mesh ref={barRef} position={[PANEL_X - 0.03, PANEL_CENTER_Y - 0.13, SYNC_DOOR_Z]} material={barMaterial}>
        <boxGeometry args={[0.03, 0.07, BAR_WIDTH]} />
      </mesh>
    </group>
  )
}

// --- Porte de sortie ------------------------------------------------------
// Une fois le passage ouvert, elle s'enfonce dans le sol (en dessous, il n'y
// a rien à voir, la caméra n'y va jamais) et ne remonte plus.

const DOOR_THICKNESS = 0.08
// Le linteau prolonge le mur épais au-dessus de la porte
const LINTEL_THICKNESS = WALL_THICKNESS
const DOOR_CLOSED_Y = FLOOR_Y + SYNC_DOOR_HEIGHT / 2
const DOOR_OPEN_Y = FLOOR_Y - SYNC_DOOR_HEIGHT / 2 - 0.05
const DOOR_SLIDE_SPEED = 2.5

function SyncDoor() {
  const open = useSyncExternalStore(subscribeSyncButtons, isSyncPassageOpen)
  const doorRef = useRef<THREE.Mesh>(null)
  const halfWidth = SYNC_DOOR_WIDTH / 2
  const lintelBottomY = FLOOR_Y + SYNC_DOOR_HEIGHT
  const lintelHeight = ROOM_HEIGHT / 2 + 0.05 - lintelBottomY
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')

  // Ordre des faces de BoxGeometry : +x, -x, +y, -y, +z, -z. Les faces ±x
  // sont celles vues depuis les deux salles : papier peint des murs.
  const lintelMaterials = useMemo(() => {
    const texture = tileTexture(wallColorMap, SYNC_DOOR_WIDTH / WALL_TILE_SIZE, lintelHeight / WALL_TILE_SIZE)
    const front = new THREE.MeshLambertMaterial({ map: texture })
    return [front, front, lintelEdgeMaterial, lintelEdgeMaterial, lintelEdgeMaterial, lintelEdgeMaterial]
  }, [wallColorMap, lintelHeight])

  // Linteau permanent : au sol on passe dessous, en sautant il bloque.
  useEffect(() => {
    setAirborneCollider('sync-door-lintel', {
      minX: SYNC_DOOR_X - LINTEL_THICKNESS / 2,
      maxX: SYNC_DOOR_X + LINTEL_THICKNESS / 2,
      minZ: SYNC_DOOR_Z - halfWidth,
      maxZ: SYNC_DOOR_Z + halfWidth,
      minY: lintelBottomY,
    })
    return () => removeAirborneCollider('sync-door-lintel')
  }, [halfWidth, lintelBottomY])

  useEffect(() => {
    if (open) return
    setCollider('sync-door', {
      minX: SYNC_DOOR_X - DOOR_THICKNESS / 2,
      maxX: SYNC_DOOR_X + DOOR_THICKNESS / 2,
      minZ: SYNC_DOOR_Z - halfWidth,
      maxZ: SYNC_DOOR_Z + halfWidth,
    })
    return () => removeCollider('sync-door')
  }, [open, halfWidth])

  useFrame((_, delta) => {
    const door = doorRef.current
    if (!door || !open) return
    door.position.y = THREE.MathUtils.damp(door.position.y, DOOR_OPEN_Y, DOOR_SLIDE_SPEED, delta)
  })

  return (
    <>
      <mesh
        position={[SYNC_DOOR_X, lintelBottomY + lintelHeight / 2, SYNC_DOOR_Z]}
        material={lintelMaterials}
        receiveShadow
      >
        <boxGeometry args={[LINTEL_THICKNESS, lintelHeight, SYNC_DOOR_WIDTH]} />
      </mesh>
      <mesh
        ref={doorRef}
        position={[SYNC_DOOR_X, DOOR_CLOSED_Y, SYNC_DOOR_Z]}
        material={doorMaterial}
        receiveShadow
      >
        <boxGeometry args={[DOOR_THICKNESS, SYNC_DOOR_HEIGHT, SYNC_DOOR_WIDTH]} />
      </mesh>
    </>
  )
}

export function SyncButtonsPuzzle() {
  return (
    <>
      {SYNC_PEDESTALS.map((pedestal) => (
        <Pedestal key={pedestal.id} id={pedestal.id} x={pedestal.x} z={pedestal.z} />
      ))}
      <IndicatorPanel />
      <SyncDoor />
    </>
  )
}

// Debug énigme 2 : un joueur fantôme maintient le bouton le plus éloigné de
// soi. En solo : appuyer sur "é", aller au pupitre restant, maintenir E 3 s.
registerDebugKey('Digit2', 'Énigme 2 : fantôme sur le bouton opposé (on/off)', () => {
  const current = getGhostButton()
  if (current) {
    setGhostButton(null)
    console.log(`[debug] fantôme retiré du bouton "${current}"`)
    return
  }
  const distance = (p: { x: number; z: number }) =>
    Math.hypot(p.x - playerPosition.x, p.z - playerPosition.z)
  const farthest = SYNC_PEDESTALS.reduce((a, b) => (distance(b) > distance(a) ? b : a))
  setGhostButton(farthest.id)
  console.log(`[debug] fantôme posé sur le bouton "${farthest.id}"`)
})
