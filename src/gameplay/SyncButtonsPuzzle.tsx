import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { useGLTF } from '@react-three/drei'
import { FittedModel } from '../scene/FittedModel'
import { ModelBoundary } from '../scene/ModelBoundary'
import { fitModel } from '../scene/fitModel'
import { SinkingDoor } from './SinkingDoor'
import { IndustrialButton } from './IndustrialButton'
import { registerInteractable } from '../interaction/interactionState'
import { playerPosition } from '../player/playerState'
import { registerRoomDebug } from '../debug/debugKeys'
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
  PEDESTAL_MODEL_PATH,
} from './syncButtonsConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2

// Vert des voyants et de la jauge. Ils brillent par eux-mêmes (émission,
// MeshBasicMaterial), sans vraie lumière : voir les règles d'éclairage.
const LAMP_ON = new THREE.Color('#5dff6a')

const gaugeBackMaterial = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.8 })

// --- Pupitres ---------------------------------------------------------------

function Pedestal({ id, x, z }: { id: SyncButtonId; x: number; z: number }) {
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

  return (
    <group position={[x, FLOOR_Y, z]}>
      {/* Porte de l'armoire tournée vers la salle (+X, la porte de sortie) */}
      <group rotation={[0, Math.PI / 2, 0]}>
        <FittedModel path={PEDESTAL_MODEL_PATH} height={PEDESTAL_HEIGHT} />
      </group>
      {/* Le bouton s'allume tant que quelqu'un le tient (soi, l'autre
          joueur ou le fantôme de debug) */}
      <IndustrialButton position={[0, PEDESTAL_HEIGHT, 0]} isHeld={() => isSyncButtonHeld(id)} />
    </group>
  )
}

// --- Panneau témoin au-dessus de la porte -----------------------------------
// Visible depuis les deux pupitres : un voyant par bouton (même côté que
// son pupitre) et une barre qui se remplit pendant les HOLD_DURATION
// secondes de maintien commun. C'est le seul moyen pour chaque joueur de
// savoir que l'autre tient son bouton.

// Assemblé à partir de deux modèles (voir CREDITS.md) : au centre le
// coffret électrique du levier de l'énigme 3, avec la jauge sur sa porte ;
// de chaque côté une lampe grillagée qui sert de voyant. Tous sont plaqués
// contre la face du mur côté salle (mur épais : sa face est à une
// demi-épaisseur de la frontière SYNC_DOOR_X, la salle est à l'ouest), leur
// face avant (+Z dans les modèles) tournée vers la salle (-X).

const PANEL_CENTER_Y = FLOOR_Y + SYNC_DOOR_HEIGHT + 0.4
const WALL_FACE_X = SYNC_DOOR_X - WALL_THICKNESS / 2
const FACE_ROOM: [number, number, number] = [0, -Math.PI / 2, 0]

const BOX_PATH = '/models/props/power_box.glb'
const BOX_HEIGHT = 0.5
const BOX_DEPTH = 0.11

// Jauge : barre horizontale sur la porte du coffret, sous le pictogramme
const BAR_WIDTH = 0.26
const BAR_Y = PANEL_CENTER_Y - 0.13
const BAR_X = WALL_FACE_X - BOX_DEPTH - 0.015

// Lampes : "Industrial Wall Lamp" (Poly Haven), gauche = côté -Z, droite =
// côté +Z, comme les pupitres
const LAMP_PATH = '/models/props/wall_lamp.glb'
const LAMP_HEIGHT = 0.3
const LAMP_DEPTH = 0.1
const LAMP_OFFSET_Z = 0.5
// Éclat (émission) d'une lampe allumée : ampoule et verre
const LAMP_GLOW = 2

// Une lampe, avec sa propre copie des matériaux pour s'allumer seule. Le
// verre du modèle utilise la "transmission" (vrai verre réfractant), qui
// coûte un rendu de plus de la scène : remplacée par une simple
// transparence. Allumer = régler l'émission (une valeur, pas de
// recompilation de shader).
function IndicatorLampModel({ isOn }: { isOn: () => boolean }) {
  const { scene } = useGLTF(LAMP_PATH)
  const { model, materials } = useMemo(() => {
    const model = fitModel(scene, { height: LAMP_HEIGHT })
    const materials: THREE.MeshStandardMaterial[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const material = (mesh.material as THREE.MeshPhysicalMaterial).clone()
      if (material.transmission > 0) {
        material.transmission = 0
        material.transparent = true
        material.opacity = 0.5
      }
      material.emissive.copy(LAMP_ON)
      material.emissiveIntensity = 0
      mesh.material = material
      materials.push(material)
    })
    return { model, materials }
  }, [scene])

  // Gardé dans une ref pour être modifié chaque frame hors du rendu React
  const materialsRef = useRef<THREE.MeshStandardMaterial[]>([])
  useEffect(() => {
    materialsRef.current = materials
  }, [materials])

  useFrame(() => {
    const glow = isOn() ? LAMP_GLOW : 0
    materialsRef.current.forEach((material) => {
      material.emissiveIntensity = glow
    })
  })

  return <primitive object={model} />
}

function IndicatorLamp({ id }: { id: SyncButtonId }) {
  const z = SYNC_DOOR_Z + (id === 'left' ? -LAMP_OFFSET_Z : LAMP_OFFSET_Z)
  return (
    <group position={[WALL_FACE_X - LAMP_DEPTH / 2, PANEL_CENTER_Y - LAMP_HEIGHT / 2, z]} rotation={FACE_ROOM}>
      <ModelBoundary name={LAMP_PATH}>
        <IndicatorLampModel isOn={() => isSyncButtonHeld(id)} />
      </ModelBoundary>
    </group>
  )
}

function IndicatorPanel() {
  const barMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: LAMP_ON.clone(), toneMapped: false }),
    [],
  )
  const barRef = useRef<THREE.Mesh>(null)

  // La progression est calculée ici, chaque frame (composant monté une
  // seule fois), puis affichée sans passer par React (pas de re-render).
  useFrame((_, delta) => {
    updateSyncProgress(delta)

    const bar = barRef.current
    if (!bar) return
    // La barre se remplit de gauche (côté -Z) à droite (côté +Z)
    const progress = Math.max(getSyncProgress(), 0.001)
    bar.scale.z = progress
    bar.position.z = SYNC_DOOR_Z - BAR_WIDTH / 2 + (BAR_WIDTH * progress) / 2
  })

  return (
    <group>
      <group position={[WALL_FACE_X - BOX_DEPTH / 2, PANEL_CENTER_Y - BOX_HEIGHT / 2, SYNC_DOOR_Z]} rotation={FACE_ROOM}>
        <FittedModel path={BOX_PATH} height={BOX_HEIGHT} />
      </group>
      {/* Jauge : fond sombre, puis la barre qui se remplit par-dessus */}
      <mesh position={[BAR_X + 0.008, BAR_Y, SYNC_DOOR_Z]} material={gaugeBackMaterial}>
        <boxGeometry args={[0.01, 0.06, BAR_WIDTH + 0.03]} />
      </mesh>
      <mesh ref={barRef} position={[BAR_X, BAR_Y, SYNC_DOOR_Z]} material={barMaterial}>
        <boxGeometry args={[0.01, 0.035, BAR_WIDTH]} />
      </mesh>
      <IndicatorLamp id="left" />
      <IndicatorLamp id="right" />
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
// soi. En solo : appuyer sur la touche de debug A, aller au pupitre restant, maintenir E 3 s.
registerRoomDebug(['sync-buttons-room'], 'A', 'Boutons synchronisés (énigme 2) : fantôme sur le bouton opposé (on/off)', () => {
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
