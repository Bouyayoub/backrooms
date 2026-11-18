import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { ModelBoundary } from '../scene/ModelBoundary'
import { setCollider, removeCollider } from '../scene/colliders'
import { registerInteractable } from '../interaction/interactionState'
import { registerRoomDebug } from '../debug/debugKeys'
import { playElevatorDoors } from '../audio/soundManager'
import { playerPosition } from '../player/playerState'
import { getZoneBounds, MINUS1_OFFSET, type ZoneBounds, type ZoneId } from '../scene/zoneConfig'
import { WallLintel } from './WallLintel'
import {
  BACKROOMS_THEME,
  ELEVATOR_METAL,
  ELEVATOR_SIDE_METAL,
  ELEVATOR_THEME,
  POOL_THEME,
  type SurfaceSkin,
} from '../scene/roomThemes'
import { useSkinMaterial } from '../scene/skinMaterial'
import { POOL_ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import {
  debugUnlockElevator,
  getCabinFloor,
  getElevatorDestination,
  isElevatorDoorOpen,
  isElevatorMoving,
  isElevatorRiding,
  isElevatorUnlocked,
  openKeypad,
  requestElevatorTravel,
  subscribeElevator,
  type Floor,
} from './elevatorState'
import { getElevatorCode } from './elevatorCode'
import {
  ELEVATOR_DOOR_HEIGHT,
  ELEVATOR_DOOR_WIDTH,
  ELEVATOR_DOOR_Z,
  ELEVATOR_X,
  FLOOR_INDICATOR_Y,
  floorOffset,
  FLOOR_Y,
  HUB_WALL_FACE_Z,
  KEYPAD_INTERACT_DISTANCE,
  KEYPAD_POSITION,
} from './elevatorConfig'

// Énigme 10 : la porte de l'ascenseur à un niveau, son cadre, l'afficheur
// du niveau et le panneau mural. Au niveau 0, le panneau ouvre la saisie du
// code (voir KeypadView) ; une fois l'ascenseur déverrouillé, il sert, à
// chaque niveau, à appeler la cabine si elle est à l'autre niveau. Logique
// dans elevatorState.
//
// Le niveau -1 est le même décor décalé de MINUS1_OFFSET (voir zoneConfig) :
// les meshes sont placés dans un groupe décalé, les colliders et objets
// interactifs (en coordonnées monde) reçoivent le décalage à part.

const PANEL_THICKNESS = 0.06
// Vitesse des battants (amortissement, comme SinkingDoor)
const SLIDE_SPEED = 2.5
const FRAME_WIDTH = 0.12
const FRAME_DEPTH = 0.04
// Habillage de l'embrasure (l'épaisseur du mur dans l'ouverture) : couvre
// les rebords en papier peint du mur du hub
const LINER_THICKNESS = 0.03
// Une fois ouverts, les battants dépassent un peu derrière l'habillage :
// sinon leur tranche tomberait pile sur le rebord du mur (deux surfaces au
// même endroit = scintillement)
const PANEL_HIDE_MARGIN = 0.02
// Au-delà, on n'entend pas les portes d'un niveau
const DOOR_SOUND_DISTANCE = 10

// Mêmes matériaux que la cabine (voir ELEVATOR_THEME et skinMaterial) ;
// le cadre reprend le métal des murs latéraux, plus sombre
const FRAME_METAL: SurfaceSkin = { ...ELEVATOR_SIDE_METAL, tint: '#6c737a' }

type FloorProps = { floor: Floor }

type Spot = { x: number; z: number }

// Position de la porte de chaque niveau (reflets du métal réglés selon
// l'éclairage autour, voir skinMaterial)
const DOOR_SPOTS: Record<Floor, Spot> = {
  0: { x: ELEVATOR_X, z: ELEVATOR_DOOR_Z },
  [-1]: { x: ELEVATOR_X + MINUS1_OFFSET.x, z: ELEVATOR_DOOR_Z + MINUS1_OFFSET.z },
}

// Centre des salles de part et d'autre de la porte : chaque face du linteau
// suit l'éclairage de sa salle, comme les murs de celle-ci (voir RoomShell)
function zoneCenter(id: ZoneId): Spot {
  const bounds = getZoneBounds(id)
  return { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }
}
const HUB_CENTERS: Record<Floor, Spot> = { 0: zoneCenter('hub'), [-1]: zoneCenter('minus1-hub') }
const CABIN_CENTERS: Record<Floor, Spot> = { 0: zoneCenter('elevator-cabin'), [-1]: zoneCenter('minus1-cabin') }
// Et leurs limites, pour raccorder le motif du linteau à leurs murs
const HUB_BOUNDS: Record<Floor, ZoneBounds> = { 0: getZoneBounds('hub'), [-1]: getZoneBounds('minus1-hub') }
const CABIN_BOUNDS: Record<Floor, ZoneBounds> = { 0: getZoneBounds('elevator-cabin'), [-1]: getZoneBounds('minus1-cabin') }

function isNearDoor(floor: Floor) {
  const spot = DOOR_SPOTS[floor]
  return Math.hypot(playerPosition.x - spot.x, playerPosition.z - spot.z) < DOOR_SOUND_DISTANCE
}

// Boîtier de l'afficheur : métal plus sombre, sans texture
const frameMaterial = new THREE.MeshStandardMaterial({ color: '#4b4e52', roughness: 0.4, metalness: 0.5 })

const LOCKED_COLOR = new THREE.Color('#ff3a24')
const OPEN_COLOR = new THREE.Color('#5dff7a')
const BUSY_COLOR = new THREE.Color('#ffa21a')

// Texture dessinée dans un canvas (pas de police à télécharger), affichée
// sur un MeshBasicMaterial : lisible quel que soit l'éclairage
function canvasMaterial(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
}

// --- Porte ------------------------------------------------------------------------
// Deux battants qui coulissent sur les côtés, à l'intérieur du mur épais
// (on ne les voit plus une fois ouverts)

function DoorPanels({ floor }: FloorProps) {
  const open = useSyncExternalStore(subscribeElevator, () => isElevatorDoorOpen(floor))
  const leftRef = useRef<THREE.Mesh>(null)
  const rightRef = useRef<THREE.Mesh>(null)
  const halfWidth = ELEVATOR_DOOR_WIDTH / 2
  const panelMaterial = useSkinMaterial(ELEVATOR_METAL, halfWidth, ELEVATOR_DOOR_HEIGHT, DOOR_SPOTS[floor])

  // Son à chaque ouverture/fermeture (pas au lancement), si on est assez près
  const wasOpen = useRef(open)
  useEffect(() => {
    if (open !== wasOpen.current && isNearDoor(floor)) playElevatorDoors()
    wasOpen.current = open
  }, [open, floor])

  useEffect(() => {
    if (open) return
    const { x: ox, z: oz } = floorOffset(floor)
    const id = `elevator-door-${floor}`
    setCollider(id, {
      minX: ELEVATOR_X + ox - halfWidth,
      maxX: ELEVATOR_X + ox + halfWidth,
      minZ: ELEVATOR_DOOR_Z + oz - PANEL_THICKNESS,
      maxZ: ELEVATOR_DOOR_Z + oz + PANEL_THICKNESS,
    })
    return () => removeCollider(id)
  }, [open, halfWidth, floor])

  useFrame((_, delta) => {
    const slide = open ? halfWidth + PANEL_HIDE_MARGIN : 0
    const left = leftRef.current
    const right = rightRef.current
    if (left) left.position.x = THREE.MathUtils.damp(left.position.x, ELEVATOR_X - halfWidth / 2 - slide, SLIDE_SPEED, delta)
    if (right) right.position.x = THREE.MathUtils.damp(right.position.x, ELEVATOR_X + halfWidth / 2 + slide, SLIDE_SPEED, delta)
  })

  const y = FLOOR_Y + ELEVATOR_DOOR_HEIGHT / 2
  return (
    <>
      <mesh ref={leftRef} position={[ELEVATOR_X - halfWidth / 2, y, ELEVATOR_DOOR_Z]} material={panelMaterial} receiveShadow>
        <boxGeometry args={[halfWidth, ELEVATOR_DOOR_HEIGHT, PANEL_THICKNESS]} />
      </mesh>
      <mesh ref={rightRef} position={[ELEVATOR_X + halfWidth / 2, y, ELEVATOR_DOOR_Z]} material={panelMaterial} receiveShadow>
        <boxGeometry args={[halfWidth, ELEVATOR_DOOR_HEIGHT, PANEL_THICKNESS]} />
      </mesh>
    </>
  )
}

// Encadrement métallique côté hub, et habillage de l'embrasure : deux
// montants contre les rebords du mur et une bande sous le linteau, sur
// toute l'épaisseur du mur
function DoorFrame({ floor }: FloorProps) {
  const halfWidth = ELEVATOR_DOOR_WIDTH / 2
  const trimMaterial = useSkinMaterial(FRAME_METAL, FRAME_WIDTH, ELEVATOR_DOOR_HEIGHT, DOOR_SPOTS[floor])
  const linerDepth = WALL_THICKNESS + 0.01
  const z = HUB_WALL_FACE_Z + FRAME_DEPTH / 2
  // Les montants s'arrêtent sous la barre du haut, qui couvre les coins :
  // deux pièces au même endroit scintilleraient
  const jambHeight = ELEVATOR_DOOR_HEIGHT
  const linerHeight = ELEVATOR_DOOR_HEIGHT - LINER_THICKNESS
  return (
    <>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[ELEVATOR_X + side * (halfWidth + FRAME_WIDTH / 2), FLOOR_Y + jambHeight / 2, z]}
          material={trimMaterial}
        >
          <boxGeometry args={[FRAME_WIDTH, jambHeight, FRAME_DEPTH]} />
        </mesh>
      ))}
      <mesh position={[ELEVATOR_X, FLOOR_Y + ELEVATOR_DOOR_HEIGHT + FRAME_WIDTH / 2, z]} material={trimMaterial}>
        <boxGeometry args={[ELEVATOR_DOOR_WIDTH + FRAME_WIDTH * 2, FRAME_WIDTH, FRAME_DEPTH]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={`liner-${side}`}
          position={[ELEVATOR_X + side * (halfWidth - LINER_THICKNESS / 2), FLOOR_Y + linerHeight / 2, ELEVATOR_DOOR_Z]}
          material={trimMaterial}
        >
          <boxGeometry args={[LINER_THICKNESS, linerHeight, linerDepth]} />
        </mesh>
      ))}
      <mesh position={[ELEVATOR_X, FLOOR_Y + ELEVATOR_DOOR_HEIGHT - LINER_THICKNESS / 2, ELEVATOR_DOOR_Z]} material={trimMaterial}>
        <boxGeometry args={[ELEVATOR_DOOR_WIDTH, LINER_THICKNESS, linerDepth]} />
      </mesh>
    </>
  )
}

// --- Afficheur de niveau ------------------------------------------------------------
// Le niveau où est la cabine (0, -1...), ou une flèche pendant le trajet

function indicatorText() {
  if (isElevatorRiding()) return getElevatorDestination() < getCabinFloor() ? '▼' : '▲'
  return String(getCabinFloor())
}

function FloorIndicator() {
  const text = useSyncExternalStore(subscribeElevator, indicatorText)
  // Redessiné seulement quand le texte change (quelques fois par trajet)
  const material = useMemo(
    () =>
      canvasMaterial(256, 128, (ctx) => {
        ctx.fillStyle = '#0a0503'
        ctx.fillRect(0, 0, 256, 128)
        ctx.fillStyle = '#ff8a2a'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = 'bold 90px monospace'
        ctx.fillText(text, 128, 68)
      }),
    [text],
  )
  useEffect(
    () => () => {
      material.map?.dispose()
      material.dispose()
    },
    [material],
  )

  return (
    <group position={[ELEVATOR_X, FLOOR_INDICATOR_Y, HUB_WALL_FACE_Z]}>
      <mesh position={[0, 0, 0.02]} material={frameMaterial}>
        <boxGeometry args={[0.5, 0.28, 0.04]} />
      </mesh>
      <mesh position={[0, 0, 0.041]} material={material}>
        <planeGeometry args={[0.4, 0.2]} />
      </mesh>
    </group>
  )
}

// --- Panneau mural --------------------------------------------------------------------
// Modèle "Access control panel Signaling" (voir CREDITS.md). Décor : la
// saisie se fait dans la vue rapprochée (KeypadView).

const KEYPAD_MODEL_PATH = '/models/props/elevator_keypad.glb'
const KEYPAD_HEIGHT = 0.32

function KeypadModel() {
  const { scene } = useGLTF(KEYPAD_MODEL_PATH)

  // Le modèle est exporté couché, face avant vers +X : on le redresse
  // (quart de tour autour de X, vérifié par un rendu Blender), on tourne sa
  // face vers +Z (la salle), puis taille voulue, centré, dos à z = 0 (contre
  // le mur).
  const model = useMemo(() => {
    const clone = scene.clone(true)
    clone.rotation.x = -Math.PI / 2
    const facing = new THREE.Group()
    facing.add(clone)
    facing.rotation.y = -Math.PI / 2
    const holder = new THREE.Group()
    holder.add(facing)
    holder.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3())
    holder.scale.setScalar(KEYPAD_HEIGHT / size.y)
    holder.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(holder)
    const center = box.getCenter(new THREE.Vector3())
    holder.position.set(-center.x, -center.y, -box.min.z)
    return holder
  }, [scene])

  return <primitive object={model} />
}

// Ce que fait le panneau de ce niveau, s'il fait quelque chose : saisie du
// code (niveau 0, verrouillé), appel de la cabine (elle est arrêtée à
// l'autre niveau), rien sinon
type PanelAction = 'code' | 'call' | null

function panelAction(floor: Floor): PanelAction {
  if (!isElevatorUnlocked()) return floor === 0 ? 'code' : null
  if (!isElevatorMoving() && getCabinFloor() !== floor) return 'call'
  return null
}

function Keypad({ floor }: FloorProps) {
  const action = useSyncExternalStore(subscribeElevator, () => panelAction(floor))
  // Voyant : rouge tant que verrouillé, vert quand la porte de ce niveau est
  // ouverte, orange sinon (cabine ailleurs ou en route). Émission de sa
  // propre copie de matériau, modifiée via la ref.
  const [lampMaterial] = useState(
    () => new THREE.MeshStandardMaterial({ color: '#202020', emissive: LOCKED_COLOR, emissiveIntensity: 2 }),
  )
  useEffect(() => () => lampMaterial.dispose(), [lampMaterial])
  const lampRef = useRef(lampMaterial)
  useFrame(() => {
    const color = !isElevatorUnlocked() ? LOCKED_COLOR : isElevatorDoorOpen(floor) ? OPEN_COLOR : BUSY_COLOR
    lampRef.current.emissive.copy(color)
  })

  useEffect(() => {
    if (!action) return
    const { x: ox, z: oz } = floorOffset(floor)
    return registerInteractable({
      id: `elevator-keypad-${floor}`,
      x: KEYPAD_POSITION.x + ox,
      z: KEYPAD_POSITION.z + oz + 0.1,
      maxDistance: KEYPAD_INTERACT_DISTANCE,
      label: action === 'code' ? 'Entrer le code' : 'Appeler l’ascenseur',
      onInteract: action === 'code' ? openKeypad : () => requestElevatorTravel(floor),
    })
  }, [action, floor])

  return (
    <group position={[KEYPAD_POSITION.x, KEYPAD_POSITION.y, KEYPAD_POSITION.z]}>
      <ModelBoundary name={KEYPAD_MODEL_PATH}>
        <KeypadModel />
      </ModelBoundary>
      <mesh position={[0, KEYPAD_HEIGHT / 2 + 0.06, 0.02]} material={lampMaterial}>
        <sphereGeometry args={[0.025, 12, 8]} />
      </mesh>
    </group>
  )
}

export function ElevatorDoor({ floor }: FloorProps) {
  const { x: ox, z: oz } = floorOffset(floor)
  return (
    <>
      <WallLintel
        id={`elevator-lintel-${floor}`}
        x={ELEVATOR_X + ox}
        z={ELEVATOR_DOOR_Z + oz}
        width={ELEVATOR_DOOR_WIDTH}
        bottomY={FLOOR_Y + ELEVATOR_DOOR_HEIGHT}
        alongX
        // Face côté hub (+Z) : la salle de ce niveau ; côté cabine (-Z) :
        // métal, comme le mur de la cabine
        positiveSkin={floor === -1 ? POOL_THEME.wall : BACKROOMS_THEME.wall}
        negativeSkin={ELEVATOR_THEME.wall}
        positiveLightAt={HUB_CENTERS[floor]}
        negativeLightAt={CABIN_CENTERS[floor]}
        positiveRoom={HUB_BOUNDS[floor]}
        negativeRoom={CABIN_BOUNDS[floor]}
        // Au niveau -1, le linteau monte jusqu'au haut plafond des poolrooms
        roomHeight={floor === -1 ? POOL_ROOM_HEIGHT : undefined}
      />
      <group position={[ox, 0, oz]}>
        <DoorPanels floor={floor} />
        <DoorFrame floor={floor} />
        <FloorIndicator />
        <Keypad floor={floor} />
      </group>
    </>
  )
}

// Debug énigme 10 : entre directement le bon code (aussi affiché dans la
// console au lancement)
registerRoomDebug(['hub', 'elevator-cabin', 'minus1-hub', 'minus1-cabin'], 'B', 'Ascenseur (énigme 10) : entrer le bon code', () => {
  debugUnlockElevator()
  console.log(`[debug] ascenseur ouvert (code ${getElevatorCode()})`)
})
