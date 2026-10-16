import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { ModelBoundary } from '../scene/ModelBoundary'
import { setCollider, removeCollider } from '../scene/colliders'
import { registerInteractable } from '../interaction/interactionState'
import { registerDebugKey } from '../debug/debugKeys'
import { playElevatorDoors } from '../audio/soundManager'
import { WallLintel } from './WallLintel'
import { ELEVATOR_METAL, ELEVATOR_SIDE_METAL, ELEVATOR_THEME, type SurfaceSkin } from '../scene/roomThemes'
import { useSkinMaterial } from '../scene/skinMaterial'
import { WALL_THICKNESS } from '../scene/dimensions'
import { debugUnlockElevator, isElevatorUnlocked, openKeypad, subscribeElevator } from './elevatorState'
import { getElevatorCode } from './elevatorCode'
import {
  ELEVATOR_DOOR_HEIGHT,
  ELEVATOR_DOOR_WIDTH,
  ELEVATOR_DOOR_Z,
  ELEVATOR_X,
  FLOOR_INDICATOR_Y,
  FLOOR_Y,
  HUB_WALL_FACE_Z,
  KEYPAD_INTERACT_DISTANCE,
  KEYPAD_POSITION,
} from './elevatorConfig'

// Énigme 10, étape 1 : la porte de l'ascenseur au fond du hub, son cadre,
// l'afficheur d'étage et le clavier mural (qui ouvre la saisie du code,
// voir KeypadView). Logique dans elevatorState.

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

// Mêmes matériaux que la cabine (voir ELEVATOR_THEME et skinMaterial) ;
// le cadre reprend le métal des murs latéraux, plus sombre
const FRAME_METAL: SurfaceSkin = { ...ELEVATOR_SIDE_METAL, tint: '#6c737a' }
// Reflets réglés selon l'éclairage autour de la porte (voir skinMaterial)
const DOOR_SPOT = { x: ELEVATOR_X, z: ELEVATOR_DOOR_Z }

// Boîtier de l'afficheur : métal plus sombre, sans texture
const frameMaterial = new THREE.MeshStandardMaterial({ color: '#4b4e52', roughness: 0.4, metalness: 0.5 })

const LOCKED_COLOR = new THREE.Color('#ff3a24')
const UNLOCKED_COLOR = new THREE.Color('#5dff7a')

// Texture dessinée une fois dans un canvas (pas de police à télécharger),
// affichée sur un MeshBasicMaterial : lisible quel que soit l'éclairage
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

function DoorPanels() {
  const open = useSyncExternalStore(subscribeElevator, isElevatorUnlocked)
  const leftRef = useRef<THREE.Mesh>(null)
  const rightRef = useRef<THREE.Mesh>(null)
  const halfWidth = ELEVATOR_DOOR_WIDTH / 2
  const panelMaterial = useSkinMaterial(ELEVATOR_METAL, halfWidth, ELEVATOR_DOOR_HEIGHT, DOOR_SPOT)

  useEffect(() => {
    if (open) {
      playElevatorDoors()
      return
    }
    setCollider('elevator-door', {
      minX: ELEVATOR_X - halfWidth,
      maxX: ELEVATOR_X + halfWidth,
      minZ: ELEVATOR_DOOR_Z - PANEL_THICKNESS,
      maxZ: ELEVATOR_DOOR_Z + PANEL_THICKNESS,
    })
    return () => removeCollider('elevator-door')
  }, [open, halfWidth])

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
function DoorFrame() {
  const halfWidth = ELEVATOR_DOOR_WIDTH / 2
  const trimMaterial = useSkinMaterial(FRAME_METAL, FRAME_WIDTH, ELEVATOR_DOOR_HEIGHT, DOOR_SPOT)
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

// --- Afficheur d'étage --------------------------------------------------------------
// Étape 1 : affiche l'étage 1 en permanence (il suivra la cabine à l'étape 2)

function FloorIndicator() {
  const material = useMemo(
    () =>
      canvasMaterial(256, 128, (ctx) => {
        ctx.fillStyle = '#0a0503'
        ctx.fillRect(0, 0, 256, 128)
        ctx.fillStyle = '#ff8a2a'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = 'bold 90px monospace'
        ctx.fillText('1', 128, 68)
      }),
    [],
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

// --- Clavier mural --------------------------------------------------------------------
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

function Keypad() {
  const unlocked = useSyncExternalStore(subscribeElevator, isElevatorUnlocked)
  // Voyant : rouge tant que verrouillé, vert ensuite (émission de sa
  // propre copie de matériau, modifiée via la ref)
  const [lampMaterial] = useState(
    () => new THREE.MeshStandardMaterial({ color: '#202020', emissive: LOCKED_COLOR, emissiveIntensity: 2 }),
  )
  useEffect(() => () => lampMaterial.dispose(), [lampMaterial])
  const lampRef = useRef(lampMaterial)
  useFrame(() => {
    lampRef.current.emissive.copy(isElevatorUnlocked() ? UNLOCKED_COLOR : LOCKED_COLOR)
  })

  // Plus rien à saisir une fois la porte ouverte
  useEffect(() => {
    if (unlocked) return
    return registerInteractable({
      id: 'elevator-keypad',
      x: KEYPAD_POSITION.x,
      z: KEYPAD_POSITION.z + 0.1,
      maxDistance: KEYPAD_INTERACT_DISTANCE,
      label: 'Entrer le code',
      onInteract: openKeypad,
    })
  }, [unlocked])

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

export function ElevatorDoor() {
  return (
    <>
      <WallLintel
        id="elevator-lintel"
        x={ELEVATOR_X}
        z={ELEVATOR_DOOR_Z}
        width={ELEVATOR_DOOR_WIDTH}
        bottomY={FLOOR_Y + ELEVATOR_DOOR_HEIGHT}
        alongX
        // Face côté cabine (-Z) : métal, comme le mur de la cabine
        negativeSkin={ELEVATOR_THEME.wall}
      />
      <DoorPanels />
      <DoorFrame />
      <FloorIndicator />
      <Keypad />
    </>
  )
}

// Debug énigme 10 : entre directement le bon code (aussi affiché dans la
// console au lancement)
registerDebugKey('Digit0', 'Énigme 10 : entrer le bon code de l’ascenseur', () => {
  debugUnlockElevator()
  console.log(`[debug] ascenseur ouvert (code ${getElevatorCode()})`)
})
