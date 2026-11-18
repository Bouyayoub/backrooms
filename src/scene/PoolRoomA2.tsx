import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLOOR_Y } from './dimensions'
import { buildTiledBoxes, type TiledBox } from './tiledGeometry'
import { setGroundSurface, removeGroundSurface } from './ground'
import { setCollider, removeCollider } from './colliders'
import { setWaterVolume, removeWaterVolume, setWaterCurrent, removeWaterCurrent } from './water'
import { POOL_THEME } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { useWaterMaterial } from './waterMaterial'
import { useCausticsMaterial } from './causticsMaterial'
import { TileStairs, type TileStairsDef } from './TileStairs'
import { PoolLadder, type PoolLadderDef } from './PoolLadder'
import { GlassCabin, type GlassCabinDef } from './GlassCabin'
import { FittedModel } from './FittedModel'
import { ModelBoundary } from './ModelBoundary'
import { fitModel } from './fitModel'
import { tileTexture } from './textureUtils'
import { registerInteractable } from '../interaction/interactionState'
import { registerRoomDebug } from '../debug/debugKeys'
import { IndustrialButton } from '../gameplay/IndustrialButton'
import { playerPosition, getEyeHeight, isPlayerGrounded } from '../player/playerState'
import { SWIM_WATERLINE } from '../player/locomotionConfig'
import {
  playDrainSuction,
  playGrate,
  playValveSqueak,
  setPumpMotor,
  setWaterFill,
} from '../audio/soundManager'
import {
  A2,
  A2_BALCONY,
  A2_BOTTOM_Y,
  A2_BOTTOM_VALVE,
  A2_CABIN,
  A2_CABIN_DOOR,
  A2_CABIN_HEIGHT,
  A2_CONTROL_DISTANCE,
  A2_DOCK,
  A2_DOCK_LANDING,
  A2_DOCK_STAIRS,
  A2_DOCK_Y,
  A2_FILL_SPOUT,
  A2_FILL_VALVE,
  A2_GRATE_HEIGHT,
  A2_GRATE_U,
  A2_LADDER,
  A2_PUMP_BUTTON,
  A2_PUMP_MOTOR,
  A2_SUCTION_MOUTH,
  A2_SUCTION_PULL,
  A2_TANK,
  A2_VALVE_HEIGHT,
  A2_VALVE_INTERACT_DISTANCE,
} from '../gameplay/a2Config'
import {
  getA2Level,
  isA2Draining,
  isA2Filling,
  isA2GrateOpen,
  isA2Purging,
  onA2Purge,
  openA2Grate,
  setLocalDrain,
  setLocalFill,
  stepA2,
  subscribeA2,
  toggleA2Ghost,
} from '../gameplay/a2State'

// SALLE A2 du niveau -1 : la salle des vannes (voir a2Config pour le
// déroulé). Toute la salle est percée (RoomShell showFloor={false}) : le
// balcon, le quai et le fond de la cuve sont des blocs carrelés.

const F = FLOOR_Y
const T = A2_BOTTOM_Y
const D = A2_DOCK_Y
const PIPES_PATH = '/models/props/pipes.glb'
const VALVE_PATH = '/models/props/valve.glb'
const PUMP_MOTOR_PATH = '/models/props/pump_motor.glb'
const PEDESTAL_PATH = '/models/props/pedestal.glb'
const TANK_CENTER = { x: (A2_TANK.minX + A2_TANK.maxX) / 2, z: (A2_TANK.minZ + A2_TANK.maxZ) / 2 }

// Hauteur des pieds du joueur local
function localFeetY() {
  return playerPosition.y - getEyeHeight()
}

// Vrai tant que les pieds du joueur local sont proches de cette hauteur, et
// posés au sol (pour n'activer une commande que depuis le bon étage : on ne
// tourne pas la vanne du fond en nageant au-dessus, ni pendant la chute
// d'un saut dans la cuve, ni les commandes de la cabine depuis la cuve)
function useLocalFeetNear(y: number, tolerance: number) {
  const [near, setNear] = useState(false)
  const nearRef = useRef(false)
  useFrame(() => {
    const next = isPlayerGrounded() && Math.abs(localFeetY() - y) < tolerance
    if (next !== nearRef.current) {
      nearRef.current = next
      setNear(next)
    }
  })
  return near
}

// --- Structure -----------------------------------------------------------------

const STAIRS: TileStairsDef = {
  id: 'minus1-a2-dock-stairs',
  bounds: A2_DOCK_STAIRS,
  axis: 'z',
  highEnd: 'max',
  topY: F,
  bottomY: D,
  steps: 4,
}

// Murs percés (arches) : leur face est avancée d'une demi-épaisseur
const PIERCED_WALL_HALF = 0.15
const SKIN = 0.1

function structureBoxes(): TiledBox[] {
  const box = (b: { minX: number; maxX: number; minZ: number; maxZ: number }, minY: number, maxY: number): TiledBox => ({ ...b, minY, maxY })
  return [
    box(A2_BALCONY, T, F),
    box(A2_DOCK, T, D),
    box(A2_DOCK_LANDING, D, F),
    // Fond de la cuve
    box(A2_TANK, T - 0.2, T),
    // Parois de la salle sous le niveau du sol (le mur de RoomShell commence
    // au sol)
    box({ minX: A2.minX, maxX: A2.maxX, minZ: A2.minZ - SKIN, maxZ: A2.minZ }, T, F),
    box({ minX: A2.minX, maxX: A2.maxX, minZ: A2.maxZ, maxZ: A2.maxZ + SKIN }, T, F),
    box({ minX: A2.maxX - PIERCED_WALL_HALF, maxX: A2.maxX, minZ: A2.minZ, maxZ: A2.maxZ }, D, F),
  ]
}

const SURFACES = [
  { id: 'minus1-a2-balcony', bounds: A2_BALCONY, y: F },
  { id: 'minus1-a2-dock', bounds: A2_DOCK, y: D },
  { id: 'minus1-a2-landing', bounds: A2_DOCK_LANDING, y: F },
  { id: 'minus1-a2-bottom', bounds: A2_TANK, y: T },
]

function Structure() {
  const geometry = useMemo(() => buildTiledBoxes(structureBoxes()), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useSkinMaterial(POOL_THEME.floor, 1, 1, TANK_CENTER)

  useEffect(() => {
    SURFACES.forEach(({ id, bounds, y }) => setGroundSurface(id, { bounds, y }))
    return () => SURFACES.forEach(({ id }) => removeGroundSurface(id))
  }, [])

  return (
    <>
      <mesh geometry={geometry} material={material} receiveShadow />
      <TileStairs def={STAIRS} lightAt={TANK_CENTER} />
    </>
  )
}

// --- Eau ------------------------------------------------------------------------
// Surface, volume de nage et caustiques suivent le niveau à chaque image

type TankSide = { position: [number, number]; rotationY: number; length: number }
const TANK_WIDTH = A2_TANK.maxX - A2_TANK.minX
const TANK_LENGTH = A2_TANK.maxZ - A2_TANK.minZ
const TANK_SIDES: TankSide[] = [
  { position: [TANK_CENTER.x, A2_TANK.minZ], rotationY: 0, length: TANK_WIDTH },
  { position: [TANK_CENTER.x, A2_TANK.maxZ], rotationY: Math.PI, length: TANK_WIDTH },
  { position: [A2_TANK.minX, TANK_CENTER.z], rotationY: Math.PI / 2, length: TANK_LENGTH },
  { position: [A2_TANK.maxX, TANK_CENTER.z], rotationY: -Math.PI / 2, length: TANK_LENGTH },
]
const WATER_SEGMENT_SIZE = 0.3
const WATER_ID = 'minus1-a2-tank'

// Aspiration : vers la bouche, pour un nageur dans la cuve
function suctionCurrent(x: number, z: number, out: { x: number; z: number }) {
  if (!isA2Purging()) return false
  if (x < A2_TANK.minX || x > A2_TANK.maxX || z < A2_TANK.minZ || z > A2_TANK.maxZ) return false
  const dx = A2_SUCTION_MOUTH.x - x
  const dz = A2_SUCTION_MOUTH.z - z
  const distance = Math.hypot(dx, dz)
  if (distance < 0.6) return false
  out.x = (dx / distance) * A2_SUCTION_PULL
  out.z = (dz / distance) * A2_SUCTION_PULL
  return true
}

function TankWater() {
  const waterMaterial = useWaterMaterial(TANK_WIDTH, TANK_LENGTH, TANK_CENTER)
  const causticsMaterial = useCausticsMaterial(TANK_CENTER)
  const surfaceRef = useRef<THREE.Mesh>(null)
  const bottomCausticsRef = useRef<THREE.Mesh>(null)
  const sideRefs = useRef<(THREE.Mesh | null)[]>([])

  useEffect(() => {
    setWaterCurrent(WATER_ID, suctionCurrent)
    return () => {
      removeWaterCurrent(WATER_ID)
      removeWaterVolume(WATER_ID)
    }
  }, [])

  useFrame(() => {
    const level = getA2Level()
    const depth = level - T
    const wet = depth > 0.02
    if (wet) setWaterVolume(WATER_ID, A2_TANK, level)
    else removeWaterVolume(WATER_ID)
    if (surfaceRef.current) {
      surfaceRef.current.visible = wet
      surfaceRef.current.position.y = level
    }
    if (bottomCausticsRef.current) bottomCausticsRef.current.visible = wet
    for (const side of sideRefs.current) {
      if (!side) continue
      side.visible = wet
      side.scale.y = Math.max(0.01, depth)
      side.position.y = T + depth / 2
    }
  })

  return (
    <>
      <mesh ref={bottomCausticsRef} position={[TANK_CENTER.x, T, TANK_CENTER.z]} rotation={[-Math.PI / 2, 0, 0]} material={causticsMaterial} renderOrder={1}>
        <planeGeometry args={[TANK_WIDTH, TANK_LENGTH]} />
      </mesh>
      {TANK_SIDES.map((side, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            sideRefs.current[i] = mesh
          }}
          position={[side.position[0], T, side.position[1]]}
          rotation={[0, side.rotationY, 0]}
          material={causticsMaterial}
          renderOrder={1}
        >
          <planeGeometry args={[side.length, 1]} />
        </mesh>
      ))}
      <mesh ref={surfaceRef} position={[TANK_CENTER.x, getA2Level(), TANK_CENTER.z]} rotation={[-Math.PI / 2, 0, 0]} material={waterMaterial} renderOrder={2}>
        <planeGeometry args={[TANK_WIDTH, TANK_LENGTH, Math.ceil(TANK_WIDTH / WATER_SEGMENT_SIZE), Math.ceil(TANK_LENGTH / WATER_SEGMENT_SIZE)]} />
      </mesh>
    </>
  )
}

// --- Grille du quai ---------------------------------------------------------------
// Tubes rouillés (comme la grille de l'énigme 3), sur toute la longueur du
// quai. Fermée, c'est une paroi (surface de sol fine et haute : on ne peut
// pas s'y hisser) ; ouverte, elle s'enfonce dans le quai.

const RUST_TEXTURES = [
  '/textures/grate/rusty_metal_color.jpg',
  '/textures/grate/rusty_metal_normal.jpg',
  '/textures/grate/rusty_metal_roughness.jpg',
]
const GRATE_TUBE_RADIUS = 0.022
const GRATE_SPACING = 0.22
const GRATE_SINK_SPEED = 0.6
const GRATE_SURFACE_ID = 'minus1-a2-grate'
const GRATE_X = A2.minX + A2_GRATE_U
// Le volant de la vanne du fond tourne tant que la grille bouge
const grateMotion = { moving: false }

function useRustMaterial() {
  const [color, normal, roughness] = useTexture(RUST_TEXTURES)
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: tileTexture(color, 0.3, 3),
        normalMap: tileTexture(normal, 0.3, 3, THREE.NoColorSpace),
        roughnessMap: tileTexture(roughness, 0.3, 3, THREE.NoColorSpace),
        metalness: 0.5,
      }),
    [color, normal, roughness],
  )
  useEffect(() => () => material.dispose(), [material])
  return material
}

function DockGrate() {
  const material = useRustMaterial()
  const groupRef = useRef<THREE.Group>(null)
  // Position de départ (lue une fois) : grille déjà ouverte si on rejoint
  // une partie en cours
  const [startOffset] = useState(() => (isA2GrateOpen() ? -(A2_GRATE_HEIGHT + 0.05) : 0))
  const offset = useRef(startOffset)
  const blocking = useRef(false)
  const wasOpen = useRef(isA2GrateOpen())

  const geometry = useMemo(() => {
    const parts: THREE.BufferGeometry[] = []
    const length = A2_DOCK.maxZ - A2_DOCK.minZ
    const count = Math.floor(length / GRATE_SPACING)
    for (let i = 0; i <= count; i++) {
      const tube = new THREE.CylinderGeometry(GRATE_TUBE_RADIUS, GRATE_TUBE_RADIUS, A2_GRATE_HEIGHT, 8)
      tube.translate(0, A2_GRATE_HEIGHT / 2, A2_DOCK.minZ + 0.05 + ((length - 0.1) * i) / count)
      parts.push(tube)
    }
    for (const y of [0.12, A2_GRATE_HEIGHT / 2, A2_GRATE_HEIGHT - 0.04]) {
      const bar = new THREE.CylinderGeometry(GRATE_TUBE_RADIUS * 1.3, GRATE_TUBE_RADIUS * 1.3, length, 8)
      bar.rotateX(Math.PI / 2)
      bar.translate(0, y, (A2_DOCK.minZ + A2_DOCK.maxZ) / 2)
      parts.push(bar)
    }
    const merged = mergeGeometries(parts)
    parts.forEach((part) => part.dispose())
    return merged
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame((_, delta) => {
    const open = isA2GrateOpen()
    if (open !== wasOpen.current) {
      wasOpen.current = open
      if (open) playGrate()
    }
    // Avance vers la position voulue, sans la dépasser (sinon elle oscille
    // autour et la vanne ne s'arrête jamais de tourner)
    const target = open ? -(A2_GRATE_HEIGHT + 0.05) : 0
    const step = GRATE_SINK_SPEED * delta
    const next = offset.current + THREE.MathUtils.clamp(target - offset.current, -step, step)
    grateMotion.moving = next !== offset.current
    offset.current = next
    if (groupRef.current) groupRef.current.position.y = D + offset.current

    // Paroi tant qu'elle dépasse assez du quai
    const shouldBlock = offset.current > -0.6
    if (shouldBlock !== blocking.current) {
      blocking.current = shouldBlock
      if (shouldBlock) {
        setGroundSurface(GRATE_SURFACE_ID, {
          bounds: { minX: GRATE_X - 0.04, maxX: GRATE_X + 0.04, minZ: A2_DOCK.minZ, maxZ: A2_DOCK.maxZ },
          y: D + A2_GRATE_HEIGHT,
        })
      } else {
        removeGroundSurface(GRATE_SURFACE_ID)
      }
    }
  })
  useEffect(() => () => removeGroundSurface(GRATE_SURFACE_ID), [])

  return (
    <group ref={groupRef} position={[GRATE_X, D + startOffset, 0]}>
      <mesh geometry={geometry} material={material} />
    </group>
  )
}

// --- Vanne du fond ------------------------------------------------------------------
// Volant debout (modèle de l'énigme 3), au fond de la cuve. Une seule
// action : la grille du quai s'abaisse (le volant tourne le temps qu'elle
// descende). Accessible les pieds au fond, ou dans l'eau jusqu'à la taille.

const WHEEL_NODE = 'valve_wheel'
const WHEEL_SPIN_SPEED = 3

function BottomValveModel() {
  const { scene } = useGLTF(VALVE_PATH)
  const model = useMemo(() => fitModel(scene, { height: A2_VALVE_HEIGHT }), [scene])
  const wheelRef = useRef<THREE.Object3D | null>(null)
  useEffect(() => {
    wheelRef.current = model.getObjectByName(WHEEL_NODE) ?? null
  }, [model])
  useFrame((_, delta) => {
    if (wheelRef.current && grateMotion.moving) wheelRef.current.rotation.y += WHEEL_SPIN_SPEED * delta
  })
  return <primitive object={model} />
}

function BottomValve() {
  const atBottom = useLocalFeetNear(T, 0.8)
  const [open, setOpen] = useState(isA2GrateOpen())
  useEffect(() => subscribeA2(() => setOpen(isA2GrateOpen())), [])

  useEffect(() => {
    const half = 0.18
    setCollider('minus1-a2-bottom-valve', {
      minX: A2_BOTTOM_VALVE.x - half,
      maxX: A2_BOTTOM_VALVE.x + half,
      minZ: A2_BOTTOM_VALVE.z - half,
      maxZ: A2_BOTTOM_VALVE.z + half,
      topY: T + A2_VALVE_HEIGHT,
    })
    return () => removeCollider('minus1-a2-bottom-valve')
  }, [])

  useEffect(() => {
    if (!atBottom || open) return
    return registerInteractable({
      id: 'minus1-a2-bottom-valve',
      x: A2_BOTTOM_VALVE.x,
      z: A2_BOTTOM_VALVE.z,
      maxDistance: A2_VALVE_INTERACT_DISTANCE,
      label: 'Tourner la vanne',
      onInteract: () => {
        playValveSqueak()
        openA2Grate()
      },
    })
  }, [atBottom, open])

  return (
    <group position={[A2_BOTTOM_VALVE.x, T, A2_BOTTOM_VALVE.z]}>
      <ModelBoundary name={VALVE_PATH}>
        <BottomValveModel />
      </ModelBoundary>
    </group>
  )
}

// --- Échelle --------------------------------------------------------------------------
// Elle s'arrête à la surface quand l'eau est assez profonde pour nager

const LADDER: PoolLadderDef = {
  id: 'minus1-a2-ladder',
  x: A2_LADDER.x,
  z: A2_LADDER.z,
  outward: A2_LADDER.outward,
  topY: F,
  bottomY: T,
  get waterY() {
    const level = getA2Level()
    return level - T > SWIM_WATERLINE + 0.05 ? level : undefined
  },
}

// --- Cabine et commandes ------------------------------------------------------------------

const CABIN: GlassCabinDef = {
  id: 'minus1-a2-cabin',
  bounds: A2_CABIN,
  floorY: F,
  height: A2_CABIN_HEIGHT,
  door: { from: A2.minX + A2_CABIN_DOOR.from, to: A2.minX + A2_CABIN_DOOR.to },
}

// Une pièce du pack de tuyaux (nœud du modèle), recentrée sur son origine
function usePipePiece(name: string) {
  const { scene } = useGLTF(PIPES_PATH)
  return useMemo(() => {
    const source = scene.getObjectByName(name)
    const piece = source ? source.clone(true) : new THREE.Group()
    piece.position.set(0, 0, 0)
    piece.rotation.set(0, 0, 0)
    return piece
  }, [scene, name])
}

// Tronçon de tuyau (pipe01 : 0,86 m, pipe02 : 1,96 m ; axe vertical)
function PipePiece({ name, position, rotation }: { name: string; position: [number, number, number]; rotation?: [number, number, number] }) {
  const piece = usePipePiece(name)
  return <primitive object={piece} position={position} rotation={rotation} />
}

// Vanne d'arrivée : colonne de tuyaux du sol au toit de la cabine, avec la
// vanne à volant rouge (et son manomètre) à hauteur de main, tournée vers
// celui qui se tient dans la cabine (-X)
function FillValve() {
  const inCabin = useLocalFeetNear(F, 0.4)
  useEffect(() => {
    const half = 0.16
    setCollider('minus1-a2-fill-valve', {
      minX: A2_FILL_VALVE.x - half,
      maxX: A2_FILL_VALVE.x + half,
      minZ: A2_FILL_VALVE.z - half,
      maxZ: A2_FILL_VALVE.z + half,
    })
    return () => removeCollider('minus1-a2-fill-valve')
  }, [])
  useEffect(() => {
    if (!inCabin) return
    return registerInteractable({
      id: 'minus1-a2-fill-valve',
      x: A2_FILL_VALVE.x,
      z: A2_FILL_VALVE.z,
      maxDistance: A2_CONTROL_DISTANCE,
      label: 'Maintenir : remplir',
      onInteract: () => setLocalFill(true),
      onRelease: () => setLocalFill(false),
    })
  }, [inCabin])

  return (
    <group position={[A2_FILL_VALVE.x, F, A2_FILL_VALVE.z]} rotation={[0, -Math.PI / 2, 0]}>
      <ModelBoundary name={PIPES_PATH}>
        <PipePiece name="modular_industrial_pipes_01_pipe01" position={[0, 0.43, 0]} />
        <PipePiece name="modular_industrial_pipes_01_pipe08" position={[0, 1.05, 0]} />
        <PipePiece name="modular_industrial_pipes_01_pipe01" position={[0, 1.67, 0]} />
      </ModelBoundary>
    </group>
  )
}

// Pompe de vidange : bouton sur un pupitre (comme l'énigme 2), allumé tant
// que quelqu'un le tient
const PEDESTAL_HEIGHT = 1
function PumpButton() {
  const inCabin = useLocalFeetNear(F, 0.4)
  useEffect(() => {
    const half = 0.25
    setCollider('minus1-a2-pump-button', {
      minX: A2_PUMP_BUTTON.x - half,
      maxX: A2_PUMP_BUTTON.x + half,
      minZ: A2_PUMP_BUTTON.z - half,
      maxZ: A2_PUMP_BUTTON.z + half,
      topY: F + PEDESTAL_HEIGHT,
    })
    return () => removeCollider('minus1-a2-pump-button')
  }, [])
  useEffect(() => {
    if (!inCabin) return
    return registerInteractable({
      id: 'minus1-a2-pump-button',
      x: A2_PUMP_BUTTON.x,
      z: A2_PUMP_BUTTON.z,
      maxDistance: A2_CONTROL_DISTANCE,
      label: 'Maintenir : vider',
      onInteract: () => setLocalDrain(true),
      onRelease: () => setLocalDrain(false),
    })
  }, [inCabin])

  return (
    <group position={[A2_PUMP_BUTTON.x, F, A2_PUMP_BUTTON.z]}>
      <group rotation={[0, -Math.PI / 2, 0]}>
        <FittedModel path={PEDESTAL_PATH} height={PEDESTAL_HEIGHT} />
      </group>
      <IndustrialButton position={[0, PEDESTAL_HEIGHT, 0]} isHeld={isA2Draining} />
    </group>
  )
}

// --- Pompe, arrivée d'eau, bouche de filtration ------------------------------------------

// Moteur de la pompe (groupe électrogène) sur le balcon : il tremble quand
// la pompe tourne. Son tuyau longe le balcon puis plonge dans la cuve.
const MOTOR_HEIGHT = 0.58
function PumpMotor() {
  const shakeRef = useRef<THREE.Group>(null)
  useEffect(() => {
    setCollider('minus1-a2-pump-motor', {
      minX: A2_PUMP_MOTOR.x - 0.45,
      maxX: A2_PUMP_MOTOR.x + 0.45,
      minZ: A2_PUMP_MOTOR.z - 0.32,
      maxZ: A2_PUMP_MOTOR.z + 0.32,
      topY: F + MOTOR_HEIGHT,
    })
    return () => removeCollider('minus1-a2-pump-motor')
  }, [])
  useFrame(({ clock }) => {
    const group = shakeRef.current
    if (!group) return
    const on = isA2Draining()
    const t = clock.elapsedTime
    group.position.set(on ? Math.sin(t * 71) * 0.004 : 0, on ? Math.abs(Math.sin(t * 53)) * 0.004 : 0, on ? Math.sin(t * 67) * 0.003 : 0)
  })
  const pipeX = A2_BALCONY.maxX + 0.25
  return (
    <>
      <group position={[A2_PUMP_MOTOR.x, F, A2_PUMP_MOTOR.z]}>
        <group ref={shakeRef}>
          <FittedModel path={PUMP_MOTOR_PATH} height={MOTOR_HEIGHT} />
        </group>
      </group>
      <ModelBoundary name={PIPES_PATH}>
        {/* Du moteur au bord, couché le long de X */}
        <PipePiece name="modular_industrial_pipes_01_pipe02" position={[pipeX - 0.98, F + 0.2, A2_PUMP_MOTOR.z]} rotation={[0, 0, Math.PI / 2]} />
        {/* Puis à la verticale dans la cuve, contre la paroi */}
        <PipePiece name="modular_industrial_pipes_01_pipe02" position={[pipeX, F - 0.78, A2_PUMP_MOTOR.z]} />
        <PipePiece name="modular_industrial_pipes_01_pipe02" position={[pipeX, F - 2.74, A2_PUMP_MOTOR.z]} />
      </ModelBoundary>
    </>
  )
}

// Arrivée d'eau : bout de tuyau qui sort de la paroi du balcon, et le jet
// qui tombe dans la cuve tant que la vanne est ouverte
const STREAM_RADIUS = 0.07
function FillSpout() {
  const streamRef = useRef<THREE.Mesh>(null)
  const streamMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#c8eef2', transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false }),
    [],
  )
  useEffect(() => () => streamMaterial.dispose(), [streamMaterial])
  const mouthX = A2_FILL_SPOUT.x + 0.2
  useFrame(({ clock }) => {
    const stream = streamRef.current
    if (!stream) return
    stream.visible = isA2Filling()
    const bottom = Math.max(getA2Level(), T)
    const length = Math.max(0.05, A2_FILL_SPOUT.y - bottom)
    stream.scale.set(1 + 0.08 * Math.sin(clock.elapsedTime * 23), length, 1)
    stream.position.y = A2_FILL_SPOUT.y - length / 2
  })
  return (
    <>
      <ModelBoundary name={PIPES_PATH}>
        <group position={[A2_FILL_SPOUT.x, A2_FILL_SPOUT.y, A2_FILL_SPOUT.z]} rotation={[0, 0, Math.PI / 2]} scale={[1, 0.6, 1]}>
          <PipePiece name="modular_industrial_pipes_01_pipe01" position={[0, 0, 0]} />
        </group>
      </ModelBoundary>
      <mesh ref={streamRef} position={[mouthX, A2_FILL_SPOUT.y, A2_FILL_SPOUT.z]} material={streamMaterial} renderOrder={2}>
        <cylinderGeometry args={[STREAM_RADIUS, STREAM_RADIUS * 1.3, 1, 12, 1, true]} />
      </mesh>
    </>
  )
}

// Bouche de filtration : grille ronde dans la paroi maxZ de la cuve
function SuctionMouth() {
  const { x, z, y, radius } = A2_SUCTION_MOUTH
  const barsRef = useRef<THREE.Group>(null)
  // Pendant l'aspiration, les pales derrière la grille tournent
  useFrame((_, delta) => {
    if (barsRef.current && isA2Purging()) barsRef.current.rotation.z += 6 * delta
  })
  return (
    <group position={[x, y, z - 0.01]} rotation={[0, Math.PI, 0]}>
      <mesh>
        <circleGeometry args={[radius, 32]} />
        <meshBasicMaterial color="#05090b" />
      </mesh>
      <group ref={barsRef} position={[0, 0, 0.02]}>
        {[0, Math.PI / 3, (2 * Math.PI) / 3].map((angle) => (
          <mesh key={angle} rotation={[0, 0, angle]}>
            <boxGeometry args={[radius * 1.9, 0.05, 0.03]} />
            <meshStandardMaterial color="#6d7376" metalness={0.6} roughness={0.4} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0, 0.03]}>
        <torusGeometry args={[radius, 0.05, 10, 40]} />
        <meshStandardMaterial color="#6d7376" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  )
}

// --- Logique (niveau, sons, debug) ------------------------------------------------------

// Volume des sons de la salle selon la distance du joueur à la cuve
function roomVolume() {
  const distance = Math.hypot(playerPosition.x - TANK_CENTER.x, playerPosition.z - TANK_CENTER.z)
  return THREE.MathUtils.clamp(1 - (distance - 8) / 10, 0, 1)
}

function A2Logic() {
  useEffect(() => onA2Purge(() => playDrainSuction(roomVolume())), [])
  useFrame((_, delta) => {
    stepA2(Math.min(delta, 0.1))
    const volume = roomVolume()
    setWaterFill(isA2Filling() ? volume : 0)
    setPumpMotor(isA2Draining() ? volume : 0)
  })
  useEffect(
    () => () => {
      setWaterFill(0)
      setPumpMotor(0)
    },
    [],
  )
  return null
}

export function PoolRoomA2() {
  return (
    <>
      <Structure />
      <TankWater />
      <DockGrate />
      <BottomValve />
      <PoolLadder def={LADDER} />
      <GlassCabin def={CABIN} />
      <FillValve />
      <PumpButton />
      <PumpMotor />
      <FillSpout />
      <SuctionMouth />
      <A2Logic />
    </>
  )
}

// Debug salle A2 : grille ouverte et eau calée dans la fenêtre du quai (un
// second appui rend la main aux vannes)
registerRoomDebug(['minus1-a2'], 'A', 'Salle A2 : grille ouverte + eau au niveau du quai (on/off)', () => {
  const on = toggleA2Ghost(F - 1.25)
  console.log(`[debug] A2 : niveau ${on ? 'imposé' : 'libre'}`)
})

useGLTF.preload(PIPES_PATH)
useGLTF.preload(PUMP_MOTOR_PATH)

