import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { SinkingDoor } from './SinkingDoor'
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

// --- Pupitres ---------------------------------------------------------------

function Pedestal({ id, x, z }: { id: SyncButtonId; x: number; z: number }) {
  const buttonMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: BUTTON_OFF.clone(), toneMapped: false }),
    [],
  )

  useEffect(() => {
    const colliderId = `sync-pedestal-${id}`
    const half = PEDESTAL_SIZE / 2
    setCollider(colliderId, {
      minX: x - half,
      maxX: x + half,
      minZ: z - half,
      maxZ: z + half,
      topY: FLOOR_Y + PEDESTAL_HEIGHT,
    })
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

function SyncDoor() {
  const open = useSyncExternalStore(subscribeSyncButtons, isSyncPassageOpen)
  return (
    <SinkingDoor
      id="sync-door"
      x={SYNC_DOOR_X}
      z={SYNC_DOOR_Z}
      width={SYNC_DOOR_WIDTH}
      height={SYNC_DOOR_HEIGHT}
      open={open}
    />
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
