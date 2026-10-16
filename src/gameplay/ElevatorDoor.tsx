import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { setCollider, removeCollider } from '../scene/colliders'
import { registerInteractable } from '../interaction/interactionState'
import { registerDebugKey } from '../debug/debugKeys'
import { playElevatorDoors } from '../audio/soundManager'
import { WallLintel } from './WallLintel'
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

const panelMaterial = new THREE.MeshStandardMaterial({ color: '#8d9196', roughness: 0.35, metalness: 0.8 })
const frameMaterial = new THREE.MeshStandardMaterial({ color: '#4b4e52', roughness: 0.4, metalness: 0.7 })
const keypadBodyMaterial = new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.5, metalness: 0.5 })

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
    const slide = open ? halfWidth : 0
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

// Encadrement métallique, côté hub
function DoorFrame() {
  const halfWidth = ELEVATOR_DOOR_WIDTH / 2
  const z = HUB_WALL_FACE_Z + FRAME_DEPTH / 2
  const jambHeight = ELEVATOR_DOOR_HEIGHT + FRAME_WIDTH
  return (
    <>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[ELEVATOR_X + side * (halfWidth + FRAME_WIDTH / 2), FLOOR_Y + jambHeight / 2, z]}
          material={frameMaterial}
        >
          <boxGeometry args={[FRAME_WIDTH, jambHeight, FRAME_DEPTH]} />
        </mesh>
      ))}
      <mesh position={[ELEVATOR_X, FLOOR_Y + ELEVATOR_DOOR_HEIGHT + FRAME_WIDTH / 2, z]} material={frameMaterial}>
        <boxGeometry args={[ELEVATOR_DOOR_WIDTH + FRAME_WIDTH * 2, FRAME_WIDTH, FRAME_DEPTH]} />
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

const KEYPAD_WIDTH = 0.22
const KEYPAD_HEIGHT = 0.32
const KEYPAD_DEPTH = 0.05

// Façade : un petit écran et une grille de touches (décor : la saisie se
// fait dans la vue rapprochée, KeypadView)
function drawKeypadFace(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas
  ctx.fillStyle = '#1d1f22'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#0b1a10'
  ctx.fillRect(16, 16, width - 32, 60)
  ctx.fillStyle = '#3c8a52'
  ctx.font = 'bold 40px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('_ _ _ _', width / 2, 48)
  const cols = 4
  const rows = 5
  const top = 96
  const cell = (width - 32) / cols
  const rowHeight = (height - top - 16) / rows
  ctx.fillStyle = '#6b6f75'
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(16 + c * cell + 5, top + r * rowHeight + 5, cell - 10, rowHeight - 10)
    }
  }
}

function Keypad() {
  const unlocked = useSyncExternalStore(subscribeElevator, isElevatorUnlocked)
  const faceMaterial = useMemo(() => canvasMaterial(220, 320, drawKeypadFace), [])
  useEffect(
    () => () => {
      faceMaterial.map?.dispose()
      faceMaterial.dispose()
    },
    [faceMaterial],
  )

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
      <mesh position={[0, 0, KEYPAD_DEPTH / 2]} material={keypadBodyMaterial} castShadow>
        <boxGeometry args={[KEYPAD_WIDTH + 0.04, KEYPAD_HEIGHT + 0.04, KEYPAD_DEPTH]} />
      </mesh>
      <mesh position={[0, 0, KEYPAD_DEPTH + 0.001]} material={faceMaterial}>
        <planeGeometry args={[KEYPAD_WIDTH, KEYPAD_HEIGHT]} />
      </mesh>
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
