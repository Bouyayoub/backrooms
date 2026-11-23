import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import { FLOOR_Y } from './dimensions'
import { buildTiledBoxes, type TiledBox } from './tiledGeometry'
import { setGroundSurface, removeGroundSurface, setLowCeiling, removeLowCeiling } from './ground'
import { setCollider, removeCollider } from './colliders'
import { setWaterVolume, removeWaterVolume, setWaterCurrent, removeWaterCurrent } from './water'
import { CONCRETE_SKIN, POOL_THEME } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { useWaterMaterial } from './waterMaterial'
import { useCausticsMaterial } from './causticsMaterial'
import { TileStairs, type TileStairsDef } from './TileStairs'
import { PoolLadder, type PoolLadderDef } from './PoolLadder'
import { FittedModel } from './FittedModel'
import { ModelBoundary } from './ModelBoundary'
import { fitModel } from './fitModel'
import { tileTexture } from './textureUtils'
import { rectsOutside } from './rects'
import { VentDucts } from './VentDucts'
import { spawnWaterRipple } from './WaterRipples'
import { WallCable, type CableRun } from './WallCable'
import { waterSurfaceAt } from './water'
import { startFloorTransition } from './floorTransition'
import { registerInteractable } from '../interaction/interactionState'
import { registerRoomDebug } from '../debug/debugKeys'
import { IndustrialButton } from '../gameplay/IndustrialButton'
import { Entity66View } from '../gameplay/Entity66'
import { fEntity } from '../gameplay/fEntityState'
import { emitNoise } from '../gameplay/noiseState'
import { playerPosition, getEyeHeight, isPlayerGrounded } from '../player/playerState'
import { isPlayerDead } from '../death/deathState'
import { startDrownDeath, startDragTo } from '../death/waterDeath'
import {
  playKeypadError,
  playLever,
  playPuzzleSolved,
  playSluiceGate,
  playValveClang,
  playWaterGrab,
  setFPropellerChurn,
  setFPumpMotor,
} from '../audio/soundManager'
import {
  F_BASIN,
  F_BASIN_CENTER,
  F_BONDE,
  F_BOTTOM_Y,
  F_BRIDGE,
  F_BRIDGE_DECK_Y,
  F_BRIDGE_DEPLOY_TIME,
  F_BRIDGE_INDICATOR,
  F_CONTROL_DISTANCE,
  F_DUCT,
  F_FOG_DEPTH,
  F_FOG_Z,
  F_INDICATOR_Y,
  F_ISLAND,
  F_ISLAND_WALL_HEIGHT,
  F_ISLAND_WALL_THICKNESS,
  F_LADDERS,
  F_LEVER,
  F_MOUTH_Z,
  F_PROPELLER,
  F_PROPELLER_DEATH_Z,
  F_PROPELLER_GRAB_RANGE,
  F_PROPELLER_PULL_RANGE,
  F_PUMP_BUTTON,
  F_PUMP_INDICATOR,
  F_PUMP_MOTOR,
  F_PUMP_NOISE_EVERY,
  F_ROOM,
  F_STAIRS,
  F_STAIRS_BOTTOM_Y,
  F_STAIR_STEPS,
  F_TRANSITION_Z,
  F_TUNNEL,
  F_TUNNEL_AXIS_Y,
  F_TUNNEL_BOTTOM_Y,
  F_TUNNEL_FLAT,
  F_TUNNEL_FLOOR_Y,
  F_TUNNEL_RADIUS,
  F_TUNNEL_RAMP,
  F_TUNNEL_TOP_Y,
  F_TUNNEL_WATER,
  F_TUNNEL_X,
  F_TUNNEL_X0,
  F_TUNNEL_X1,
  fAt,
} from '../gameplay/fConfig'
import {
  cutFPropeller,
  debugSolveF,
  getFLevel,
  isFAtThreshold,
  isFBridgeDeployed,
  isFDraining,
  isFLocalDraining,
  isFPropellerOff,
  isFPumpPowered,
  isFSolved,
  onFSolved,
  setLocalFDrain,
  stepF,
  subscribeF,
  toggleFDebugBranches,
} from '../gameplay/fState'

// SALLE F du niveau -1 : la Grande Bonde (voir fConfig pour le déroulé).
// Tout le sol est percé (RoomShell showFloor={false}) : quais, îlot, fond du
// bassin et toit du tunnel sont des blocs carrelés.

const F = FLOOR_Y
const T = F_BOTTOM_Y
const PIPES_PATH = '/models/props/pipes.glb'
const PUMP_MOTOR_PATH = '/models/props/pump_motor.glb'
const PEDESTAL_PATH = '/models/props/pedestal.glb'
const INDICATOR_PATH = '/models/props/wall_lamp.glb'
const RUST_TEXTURES = [
  '/textures/grate/rusty_metal_color.jpg',
  '/textures/grate/rusty_metal_normal.jpg',
  '/textures/grate/rusty_metal_roughness.jpg',
]

// Pieds du joueur local
function localFeetY() {
  return playerPosition.y - getEyeHeight()
}
function inside(b: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
}

// Vrai tant que le joueur local se tient debout, pieds près de `y`, dans `area`
function useLocalStandingIn(area: { minX: number; maxX: number; minZ: number; maxZ: number }, y: number) {
  const [standing, setStanding] = useState(false)
  const ref = useRef(false)
  useFrame(() => {
    const next =
      isPlayerGrounded() && Math.abs(localFeetY() - y) < 0.3 && inside(area, playerPosition.x, playerPosition.z)
    if (next !== ref.current) {
      ref.current = next
      setStanding(next)
    }
  })
  return standing
}

// Suit une valeur lue chaque image (état de la salle) sans re-render inutile
function useFrameValue<V>(read: () => V) {
  const [value, setValue] = useState(read)
  const ref = useRef(value)
  useFrame(() => {
    const next = read()
    if (next !== ref.current) {
      ref.current = next
      setValue(next)
    }
  })
  return value
}

// Volume d'un son selon la distance au joueur
function volumeAt(x: number, z: number, reach = 22) {
  const distance = Math.hypot(playerPosition.x - x, playerPosition.z - z)
  return THREE.MathUtils.clamp(1 - (distance - 3) / reach, 0, 1)
}

// Acier rouillé (comme les grilles de A2 et B2), répété tous les 0,5 m
function useRustMaterial(repeatX: number, repeatY: number) {
  const [color, normal, roughness] = useTexture(RUST_TEXTURES)
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: tileTexture(color, repeatX, repeatY),
        normalMap: tileTexture(normal, repeatX, repeatY, THREE.NoColorSpace),
        roughnessMap: tileTexture(roughness, repeatX, repeatY, THREE.NoColorSpace),
        metalness: 0.5,
      }),
    [color, normal, roughness, repeatX, repeatY],
  )
  useEffect(() => () => material.dispose(), [material])
  return material
}

// --- Structure -------------------------------------------------------------------
// Quais tout autour du bassin (hors tunnel), îlot, fond du bassin, toit du
// tunnel (sous le quai du fond)

const QUAY_RECTS = rectsOutside(F_ROOM, [F_BASIN, F_TUNNEL])

// Muret de l'îlot : tout autour, sauf en face de la passerelle (côté Ouest)
const W = F_ISLAND_WALL_THICKNESS
const ISLAND_WALL_TOP = F + F_ISLAND_WALL_HEIGHT
const ISLAND_WALLS = [
  { minX: F_ISLAND.minX, maxX: F_ISLAND.maxX, minZ: F_ISLAND.minZ, maxZ: F_ISLAND.minZ + W },
  { minX: F_ISLAND.minX, maxX: F_ISLAND.maxX, minZ: F_ISLAND.maxZ - W, maxZ: F_ISLAND.maxZ },
  { minX: F_ISLAND.maxX - W, maxX: F_ISLAND.maxX, minZ: F_ISLAND.minZ + W, maxZ: F_ISLAND.maxZ - W },
  { minX: F_ISLAND.minX, maxX: F_ISLAND.minX + W, minZ: F_ISLAND.minZ + W, maxZ: F_BRIDGE.minZ },
  { minX: F_ISLAND.minX, maxX: F_ISLAND.minX + W, minZ: F_BRIDGE.maxZ, maxZ: F_ISLAND.maxZ - W },
]
// L'ouverture du muret, fermée (invisible : le volet relevé de la passerelle
// la masque) tant que la passerelle n'est pas déployée
const ISLAND_GAP = { minX: F_ISLAND.minX, maxX: F_ISLAND.minX + W, minZ: F_BRIDGE.minZ, maxZ: F_BRIDGE.maxZ }

function structureBoxes(): TiledBox[] {
  const box = (b: { minX: number; maxX: number; minZ: number; maxZ: number }, minY: number, maxY: number): TiledBox => ({ ...b, minY, maxY })
  return [
    ...QUAY_RECTS.map((rect) => box(rect, T, F)),
    box(F_ISLAND, T, F),
    ...ISLAND_WALLS.map((wall) => box(wall, F, ISLAND_WALL_TOP)),
    box(F_BASIN, T - 0.2, T),
    box(F_TUNNEL, F_TUNNEL_TOP_Y, F),
    // Sous le tube (entre le fond du bassin et le bas de la bouche)
    box(F_TUNNEL, T, F_TUNNEL_BOTTOM_Y),
  ]
}

function Structure() {
  const geometry = useMemo(() => buildTiledBoxes(structureBoxes()), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useSkinMaterial(POOL_THEME.floor, 1, 1, F_BASIN_CENTER)

  useEffect(() => {
    QUAY_RECTS.forEach((rect, i) => setGroundSurface(`minus1-f-quay-${i}`, { bounds: rect, y: F }))
    setGroundSurface('minus1-f-island', { bounds: F_ISLAND, y: F })
    ISLAND_WALLS.forEach((wall, i) => setGroundSurface(`minus1-f-island-wall-${i}`, { bounds: wall, y: ISLAND_WALL_TOP }))
    setGroundSurface('minus1-f-bottom', { bounds: F_BASIN, y: T })
    setGroundSurface('minus1-f-tunnel-roof', { bounds: F_TUNNEL, y: F, thickness: F - F_TUNNEL_TOP_Y })
    return () => {
      QUAY_RECTS.forEach((_, i) => removeGroundSurface(`minus1-f-quay-${i}`))
      removeGroundSurface('minus1-f-island')
      ISLAND_WALLS.forEach((_, i) => removeGroundSurface(`minus1-f-island-wall-${i}`))
      removeGroundSurface('minus1-f-bottom')
      removeGroundSurface('minus1-f-tunnel-roof')
    }
  }, [])

  return <mesh geometry={geometry} material={material} receiveShadow />
}

// --- Eau -------------------------------------------------------------------------
// Comme la cuve de A2 : surface, volume de nage et caustiques suivent le
// niveau. Le tunnel a sa propre surface (sous son plafond)

const BASIN_WIDTH = F_BASIN.maxX - F_BASIN.minX
const BASIN_LENGTH = F_BASIN.maxZ - F_BASIN.minZ
const BASIN_MID = { x: (F_BASIN.minX + F_BASIN.maxX) / 2, z: (F_BASIN.minZ + F_BASIN.maxZ) / 2 }
const BASIN_SIDES: { position: [number, number]; rotationY: number; length: number }[] = [
  { position: [BASIN_MID.x, F_BASIN.minZ], rotationY: 0, length: BASIN_WIDTH },
  { position: [BASIN_MID.x, F_BASIN.maxZ], rotationY: Math.PI, length: BASIN_WIDTH },
  { position: [F_BASIN.minX, BASIN_MID.z], rotationY: Math.PI / 2, length: BASIN_LENGTH },
  { position: [F_BASIN.maxX, BASIN_MID.z], rotationY: -Math.PI / 2, length: BASIN_LENGTH },
]
const TUNNEL_WATER_WIDTH = F_TUNNEL_WATER.maxX - F_TUNNEL_WATER.minX
const TUNNEL_WATER_LENGTH = F_TUNNEL_WATER.maxZ - F_TUNNEL_WATER.minZ
const TUNNEL_WATER_MID = { x: F_TUNNEL_X, z: (F_TUNNEL_WATER.minZ + F_TUNNEL_WATER.maxZ) / 2 }
const WATER_ID = 'minus1-f-basin'
const TUNNEL_WATER_ID = 'minus1-f-tunnel'
// Le tunnel est noyé jusqu'à son plafond tant que l'eau est plus haute
const TUNNEL_WATER_MAX = F_TUNNEL_TOP_Y - 0.15

// Aspiration de l'hélice : vers ses pales, pour un nageur près de la bouche
// ou dans le tunnel
function propellerCurrent(x: number, z: number, out: { x: number; z: number }) {
  if (isFPropellerOff()) return false
  const inTunnel = inside(F_TUNNEL_WATER, x, z)
  const toMouth = Math.hypot(x - F_TUNNEL_X, z - F_MOUTH_Z)
  if (!inTunnel && toMouth > F_PROPELLER_PULL_RANGE) return false
  const dx = F_PROPELLER.x - x
  const dz = F_PROPELLER.z - z
  const distance = Math.hypot(dx, dz) || 1
  const strength = inTunnel ? 1.6 : 0.5 + 1.1 * (1 - toMouth / F_PROPELLER_PULL_RANGE)
  out.x = (dx / distance) * strength
  out.z = (dz / distance) * strength
  return true
}

function FWater() {
  const waterMaterial = useWaterMaterial(BASIN_WIDTH, BASIN_LENGTH, BASIN_MID)
  const tunnelWaterMaterial = useWaterMaterial(TUNNEL_WATER_WIDTH, TUNNEL_WATER_LENGTH, TUNNEL_WATER_MID)
  const causticsMaterial = useCausticsMaterial(BASIN_MID)
  const surfaceRef = useRef<THREE.Mesh>(null)
  const tunnelSurfaceRef = useRef<THREE.Mesh>(null)
  const sideRefs = useRef<(THREE.Mesh | null)[]>([])

  useEffect(() => {
    setWaterCurrent(WATER_ID, propellerCurrent)
    return () => {
      removeWaterCurrent(WATER_ID)
      removeWaterVolume(WATER_ID)
      removeWaterVolume(TUNNEL_WATER_ID)
    }
  }, [])

  useFrame(() => {
    const level = getFLevel()
    const depth = level - T
    setWaterVolume(WATER_ID, F_BASIN, level)
    const tunnelLevel = Math.min(level, TUNNEL_WATER_MAX)
    setWaterVolume(TUNNEL_WATER_ID, F_TUNNEL_WATER, tunnelLevel)
    if (surfaceRef.current) surfaceRef.current.position.y = level
    if (tunnelSurfaceRef.current) tunnelSurfaceRef.current.position.y = tunnelLevel
    for (const side of sideRefs.current) {
      if (!side) continue
      side.scale.y = Math.max(0.01, depth)
      side.position.y = T + depth / 2
    }
  })

  return (
    <>
      <mesh position={[BASIN_MID.x, T + 0.005, BASIN_MID.z]} rotation={[-Math.PI / 2, 0, 0]} material={causticsMaterial} renderOrder={1}>
        <planeGeometry args={[BASIN_WIDTH, BASIN_LENGTH]} />
      </mesh>
      {BASIN_SIDES.map((side, i) => (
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
      <mesh ref={surfaceRef} position={[BASIN_MID.x, getFLevel(), BASIN_MID.z]} rotation={[-Math.PI / 2, 0, 0]} material={waterMaterial} renderOrder={2}>
        <planeGeometry args={[BASIN_WIDTH, BASIN_LENGTH, Math.ceil(BASIN_WIDTH / 0.3), Math.ceil(BASIN_LENGTH / 0.3)]} />
      </mesh>
      <mesh
        ref={tunnelSurfaceRef}
        position={[TUNNEL_WATER_MID.x, TUNNEL_WATER_MAX, TUNNEL_WATER_MID.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={tunnelWaterMaterial}
        renderOrder={2}
      >
        <planeGeometry args={[TUNNEL_WATER_WIDTH, TUNNEL_WATER_LENGTH, 10, 10]} />
      </mesh>
    </>
  )
}

// --- La Bonde : la grande évacuation du bassin. Un trou noir au fond, sous
// une grille d'acier (barreaux et cercles) ; des remous montent à la
// surface au-dessus. C'est de là que sort l'Ombre

function Bonde() {
  const material = useRustMaterial(3, 0.3)
  const ripple = useRef(0)
  useFrame((_, delta) => {
    ripple.current += delta
    if (ripple.current > 1.8) {
      ripple.current = 0
      spawnWaterRipple(F_BONDE.x + (Math.random() - 0.5) * 0.8, getFLevel(), F_BONDE.z + (Math.random() - 0.5) * 0.8, 0.9, 0.25)
    }
  })
  const r = F_BONDE.radius
  return (
    <group position={[F_BONDE.x, T, F_BONDE.z]}>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <circleGeometry args={[r, 40]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      {/* Cercles de la grille (le bord, puis un anneau intérieur) */}
      {[r, r * 0.55].map((radius) => (
        <mesh key={radius} material={material} position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius, 0.06, 8, 40]} />
        </mesh>
      ))}
      {/* Barreaux */}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} material={material} position={[0, 0.06, 0]} rotation={[0, (i * Math.PI) / 6, 0]}>
          <boxGeometry args={[2 * r, 0.07, 0.08]} />
        </mesh>
      ))}
    </group>
  )
}

// --- Tunnel : bouche ronde dans la paroi du bassin, tube de béton, rampe
// qui sort de l'eau, palier, escalier qui descend dans le brouillard

const TUNNEL_LENGTH = F_ROOM.maxZ - F_MOUTH_Z
// La rampe part du fond du bassin (sous les pieds d'un nageur) : il reprend
// pied en douceur en avançant. Partie plus haut que ses pieds, il passait au
// travers en cessant de nager
const RAMP_RISE = F_TUNNEL_FLOOR_Y - T
const RAMP_RUN = F_TUNNEL_RAMP.maxZ - F_TUNNEL_RAMP.minZ
const RAMP_ANGLE = Math.atan2(RAMP_RISE, RAMP_RUN)
const FLOOR_WIDTH = 3
// Faible lueur propre du béton du tunnel (aucun plafonnier n'y éclaire)
const TUNNEL_GLOW = '#2e2c28'

// Carré percé d'un rond : bouche cerclée dans la paroi carrelée du bassin
function buildMouthGeometry() {
  const half = (F_TUNNEL_X1 - F_TUNNEL_X0) / 2
  const shape = new THREE.Shape()
  shape.moveTo(-half, -F_TUNNEL_RADIUS)
  shape.lineTo(half, -F_TUNNEL_RADIUS)
  shape.lineTo(half, F_TUNNEL_RADIUS)
  shape.lineTo(-half, F_TUNNEL_RADIUS)
  shape.lineTo(-half, -F_TUNNEL_RADIUS)
  const hole = new THREE.Path()
  hole.absarc(0, 0, F_TUNNEL_RADIUS - 0.02, 0, Math.PI * 2, true)
  shape.holes.push(hole)
  return new THREE.ShapeGeometry(shape, 32)
}

function Tunnel() {
  const tile = useSkinMaterial(POOL_THEME.wall, 1, 1, F_BASIN_CENTER)
  const concrete = useSkinMaterial(CONCRETE_SKIN, 2 * Math.PI * F_TUNNEL_RADIUS, TUNNEL_LENGTH)
  const floorConcreteBase = useSkinMaterial(CONCRETE_SKIN, FLOOR_WIDTH, 2)
  const floorConcrete = useMemo(() => {
    const material = floorConcreteBase.clone() as THREE.MeshLambertMaterial
    material.emissive = new THREE.Color(TUNNEL_GLOW)
    material.emissiveMap = material.map
    return material
  }, [floorConcreteBase])
  useEffect(() => () => floorConcrete.dispose(), [floorConcrete])
  // Le tube se voit de l'intérieur
  const tubeMaterial = useMemo(() => {
    const material = concrete.clone() as THREE.MeshLambertMaterial
    material.side = THREE.BackSide
    // Une faible lueur propre : sans plafonnier, le tube serait tout noir
    material.emissive = new THREE.Color(TUNNEL_GLOW)
    material.emissiveMap = material.map
    return material
  }, [concrete])
  useEffect(() => () => tubeMaterial.dispose(), [tubeMaterial])
  const mouthGeometry = useMemo(() => buildMouthGeometry(), [])
  useEffect(() => () => mouthGeometry.dispose(), [mouthGeometry])
  const ringMaterial = useRustMaterial(10, 0.3)

  useEffect(() => {
    setGroundSurface('minus1-f-tunnel-ramp', { bounds: F_TUNNEL_RAMP, y: T, ramp: { axis: 'z', toY: F_TUNNEL_FLOOR_Y } })
    setGroundSurface('minus1-f-tunnel-flat', { bounds: F_TUNNEL_FLAT, y: F_TUNNEL_FLOOR_Y })
    setLowCeiling('minus1-f-tunnel', F_TUNNEL, F_TUNNEL_TOP_Y - 0.05)
    return () => {
      removeGroundSurface('minus1-f-tunnel-ramp')
      removeGroundSurface('minus1-f-tunnel-flat')
      removeLowCeiling('minus1-f-tunnel')
    }
  }, [])

  const stairs: TileStairsDef = useMemo(
    () => ({
      id: 'minus1-f-stairs',
      bounds: F_STAIRS,
      axis: 'z',
      highEnd: 'min',
      topY: F_TUNNEL_FLOOR_Y,
      bottomY: F_STAIRS_BOTTOM_Y,
      steps: F_STAIR_STEPS,
    }),
    [],
  )

  return (
    <>
      {/* Bouche : paroi carrelée percée, cerclée d'acier */}
      <mesh geometry={mouthGeometry} material={tile} position={[F_TUNNEL_X, F_TUNNEL_AXIS_Y, F_MOUTH_Z - 0.005]} rotation={[0, Math.PI, 0]} />
      <mesh material={ringMaterial} position={[F_TUNNEL_X, F_TUNNEL_AXIS_Y, F_MOUTH_Z]}>
        <torusGeometry args={[F_TUNNEL_RADIUS, 0.09, 10, 48]} />
      </mesh>
      {/* Tube */}
      <mesh material={tubeMaterial} position={[F_TUNNEL_X, F_TUNNEL_AXIS_Y, F_MOUTH_Z + TUNNEL_LENGTH / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[F_TUNNEL_RADIUS, F_TUNNEL_RADIUS, TUNNEL_LENGTH, 32, 1, true]} />
      </mesh>
      {/* Fond du tube, derrière le brouillard */}
      <mesh position={[F_TUNNEL_X, F_TUNNEL_AXIS_Y, F_ROOM.maxZ - 0.02]} rotation={[0, Math.PI, 0]}>
        <circleGeometry args={[F_TUNNEL_RADIUS, 32]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      {/* Rampe qui sort de l'eau, puis palier */}
      <mesh
        material={floorConcrete}
        position={[F_TUNNEL_X, (T + F_TUNNEL_FLOOR_Y) / 2, (F_TUNNEL_RAMP.minZ + F_TUNNEL_RAMP.maxZ) / 2]}
        rotation={[-Math.PI / 2 - RAMP_ANGLE, 0, 0]}
      >
        <planeGeometry args={[FLOOR_WIDTH, Math.hypot(RAMP_RISE, RAMP_RUN)]} />
      </mesh>
      <mesh
        material={floorConcrete}
        position={[F_TUNNEL_X, F_TUNNEL_FLOOR_Y, (F_TUNNEL_FLAT.minZ + F_TUNNEL_FLAT.maxZ) / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[FLOOR_WIDTH, F_TUNNEL_FLAT.maxZ - F_TUNNEL_FLAT.minZ]} />
      </mesh>
      <TileStairs def={stairs} skin={CONCRETE_SKIN} glow={TUNNEL_GLOW} />
      {/* Fente de la fosse où l'hélice descend, en travers du sol */}
      <mesh position={[F_TUNNEL_X, F_TUNNEL_FLOOR_Y + 0.006, F_PROPELLER.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[FLOOR_WIDTH - 0.2, 0.32]} />
        <meshBasicMaterial color="#050505" />
      </mesh>
    </>
  )
}

// Murs du tube et hélice qui tourne : des obstacles, mais seulement pour qui
// est en bas, dans le tunnel (un collider bloque à toutes les hauteurs : il
// gênerait ceux qui marchent sur le quai au-dessus). Chaque joueur gère les
// siens (les colliders ne sont pas partagés).
function TunnelColliders() {
  const active = useRef({ walls: false, propeller: false })
  useEffect(
    () => () => {
      removeCollider('minus1-f-tunnel-west')
      removeCollider('minus1-f-tunnel-east')
      removeCollider('minus1-f-propeller')
    },
    [],
  )
  useFrame(() => {
    const below = localFeetY() < F_TUNNEL_TOP_Y && playerPosition.z > F_MOUTH_Z - 1 && Math.abs(playerPosition.x - F_TUNNEL_X) < 3
    if (below !== active.current.walls) {
      active.current.walls = below
      if (below) {
        setCollider('minus1-f-tunnel-west', { minX: F_TUNNEL_X0 - 0.4, maxX: F_TUNNEL_X0 + 0.1, minZ: F_MOUTH_Z, maxZ: F_ROOM.maxZ })
        setCollider('minus1-f-tunnel-east', { minX: F_TUNNEL_X1 - 0.1, maxX: F_TUNNEL_X1 + 0.4, minZ: F_MOUTH_Z, maxZ: F_ROOM.maxZ })
      } else {
        removeCollider('minus1-f-tunnel-west')
        removeCollider('minus1-f-tunnel-east')
      }
    }
    // L'hélice bloque tant qu'elle n'est pas descendue dans sa fosse
    const blocking = below && propellerSink.amount < 0.7
    if (blocking !== active.current.propeller) {
      active.current.propeller = blocking
      if (blocking) {
        setCollider('minus1-f-propeller', { minX: F_TUNNEL_X0, maxX: F_TUNNEL_X1, minZ: F_PROPELLER.z - 0.1, maxZ: F_PROPELLER.z + 0.1 })
      } else {
        removeCollider('minus1-f-propeller')
      }
    }
  })
  return null
}

// --- Hélice : moyeu et quatre pales rouillées, sur un support en croix.
// Elle tourne vite ; coupée, elle ralentit, s'arrête, puis descend dans sa
// fosse sous le sol du tunnel : la voie est libre
const PROPELLER_SPEED = 9
// Elle descend une fois presque arrêtée, de toute sa hauteur, en tant de s
const PROPELLER_SINK_FROM_SPEED = 0.6
const PROPELLER_SINK_DEPTH = 2 * F_TUNNEL_RADIUS + 0.2
const PROPELLER_SINK_TIME = 2.5
// Avancement de la descente (0 à 1), lu aussi par TunnelColliders
const propellerSink = { amount: 0 }
// Trailer : l'hélice s'arrête et descend plus vite (1 = vitesse du jeu)
export const F_PROPELLER_TRAILER = { timeScale: 1 }

function Propeller() {
  const groupRef = useRef<THREE.Group>(null)
  const rotorRef = useRef<THREE.Group>(null)
  const material = useRustMaterial(2, 2)
  const speed = useRef(PROPELLER_SPEED)
  const sinkSound = useRef(false)
  useFrame((_, rawDelta) => {
    const delta = rawDelta * F_PROPELLER_TRAILER.timeScale
    const off = isFPropellerOff()
    speed.current = off ? speed.current * Math.exp(-delta * 0.9) : PROPELLER_SPEED
    if (rotorRef.current) rotorRef.current.rotation.z += speed.current * delta
    if (off && speed.current < PROPELLER_SINK_FROM_SPEED && propellerSink.amount < 1) {
      if (!sinkSound.current) {
        sinkSound.current = true
        playSluiceGate(volumeAt(F_PROPELLER.x, F_PROPELLER.z, 26))
      }
      propellerSink.amount = Math.min(1, propellerSink.amount + delta / PROPELLER_SINK_TIME)
    }
    if (groupRef.current) groupRef.current.position.y = F_PROPELLER.y - PROPELLER_SINK_DEPTH * THREE.MathUtils.smoothstep(propellerSink.amount, 0, 1)
  })
  const blade = F_PROPELLER.radius - 0.2
  return (
    <group ref={groupRef} position={[F_PROPELLER.x, F_PROPELLER.y, F_PROPELLER.z]}>
      <group ref={rotorRef}>
        <mesh material={material} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.22, 0.26, 0.45, 16]} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <group key={i} rotation={[0, 0, (i * Math.PI) / 2]}>
            <mesh material={material} position={[0, 0.2 + blade / 2, 0]} rotation={[0, 0.5, 0]}>
              <boxGeometry args={[0.42, blade, 0.05]} />
            </mesh>
          </group>
        ))}
      </group>
      {/* Support en croix, derrière (fixe) */}
      {[0, Math.PI / 2].map((angle) => (
        <mesh key={angle} material={material} position={[0, 0, 0.4]} rotation={[0, 0, angle + Math.PI / 4]}>
          <boxGeometry args={[F_TUNNEL_RADIUS * 2, 0.1, 0.1]} />
        </mesh>
      ))}
    </group>
  )
}

// --- Brouillard de l'escalier : des voiles de brume de plus en plus
// épais ; on voit les premières marches, puis plus rien

function buildFogTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  const data = c.createImageData(size, size)
  // Bruit doux : somme de sinus déphasés (pas de motif visible une fois flou)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2
      const v = (y / size) * Math.PI * 2
      const n = 0.5 + 0.18 * Math.sin(u * 2 + Math.sin(v * 3)) + 0.16 * Math.sin(v * 2 + Math.cos(u * 3)) + 0.1 * Math.sin((u + v) * 5)
      const a = Math.round(Math.min(1, Math.max(0, n)) * 255)
      const i = (y * size + x) * 4
      data.data[i] = data.data[i + 1] = data.data[i + 2] = a
      data.data[i + 3] = 255
    }
  }
  c.putImageData(data, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

const FOG_LAYERS = [0.3, 0.45, 0.6, 0.75, 0.9, 1]
const FOG_COLOR = '#353c3a'

function StairFog() {
  const texture = useMemo(() => buildFogTexture(), [])
  const materials = useMemo(
    () =>
      FOG_LAYERS.map((opacity, i) => {
        const last = i === FOG_LAYERS.length - 1
        return new THREE.MeshBasicMaterial({
          color: FOG_COLOR,
          alphaMap: last ? null : texture,
          transparent: !last,
          opacity,
          depthWrite: last,
          fog: false,
        })
      }),
    [texture],
  )
  useEffect(
    () => () => {
      texture.dispose()
      materials.forEach((material) => material.dispose())
    },
    [texture, materials],
  )
  useFrame((_, delta) => {
    texture.offset.x += delta * 0.03
    texture.offset.y += delta * 0.012
  })
  return (
    <>
      {FOG_LAYERS.map((_, i) => (
        <mesh
          key={i}
          material={materials[i]}
          position={[F_TUNNEL_X, F_TUNNEL_AXIS_Y, F_FOG_Z + (i / (FOG_LAYERS.length - 1)) * F_FOG_DEPTH]}
          rotation={[0, Math.PI, 0]}
          renderOrder={4}
        >
          {/* Plus large que le tube : ses bords sont cachés par les parois */}
          <circleGeometry args={[F_TUNNEL_RADIUS + 0.8, 32]} />
        </mesh>
      ))}
    </>
  )
}

// --- Pompe principale (quai Est) ------------------------------------------------------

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
function PipePiece({ position, rotation }: { position: [number, number, number]; rotation?: [number, number, number] }) {
  const piece = usePipePiece('modular_industrial_pipes_01_pipe02')
  return <primitive object={piece} position={position} rotation={rotation} />
}

const PEDESTAL_HEIGHT = 1
const MOTOR_HEIGHT = 0.95
const EAST_QUAY = { minX: F_BASIN.maxX, maxX: F_ROOM.maxX, minZ: F_ROOM.minZ, maxZ: F_ROOM.maxZ }

type PumpMode = 'off' | 'ready' | 'done'
function pumpMode(): PumpMode {
  if (!isFPumpPowered()) return 'off'
  return isFAtThreshold() ? 'done' : 'ready'
}

function Pump() {
  const standing = useLocalStandingIn(EAST_QUAY, F)
  const mode = useFrameValue(pumpMode)
  const shakeRef = useRef<THREE.Group>(null)
  useEffect(() => {
    const half = 0.25
    setCollider('minus1-f-pump-button', {
      minX: F_PUMP_BUTTON.x - half,
      maxX: F_PUMP_BUTTON.x + half,
      minZ: F_PUMP_BUTTON.z - half,
      maxZ: F_PUMP_BUTTON.z + half,
      topY: F + PEDESTAL_HEIGHT,
    })
    setCollider('minus1-f-pump-motor', {
      minX: F_PUMP_MOTOR.x - 0.55,
      maxX: F_PUMP_MOTOR.x + 0.55,
      minZ: F_PUMP_MOTOR.z - 0.75,
      maxZ: F_PUMP_MOTOR.z + 0.75,
      topY: F + MOTOR_HEIGHT,
    })
    return () => {
      removeCollider('minus1-f-pump-button')
      removeCollider('minus1-f-pump-motor')
    }
  }, [])
  useEffect(() => {
    if (!standing) return
    const common = { id: 'minus1-f-pump', x: F_PUMP_BUTTON.x, z: F_PUMP_BUTTON.z, maxDistance: F_CONTROL_DISTANCE }
    if (mode === 'off') return registerInteractable({ ...common, label: 'Pompe : pas de courant', onInteract: () => playKeypadError() })
    if (mode === 'done') return registerInteractable({ ...common, label: 'Bassin vidé', onInteract: () => {} })
    return registerInteractable({
      ...common,
      label: 'Maintenir : vider le bassin',
      onInteract: () => setLocalFDrain(true),
      onRelease: () => setLocalFDrain(false),
    })
  }, [standing, mode])
  // Lâchée d'office quand elle n'a plus de raison de tourner
  useEffect(() => {
    if (mode !== 'ready') setLocalFDrain(false)
  }, [mode])
  useFrame(({ clock }) => {
    const group = shakeRef.current
    if (!group) return
    const on = isFDraining()
    const t = clock.elapsedTime
    group.position.set(on ? Math.sin(t * 71) * 0.006 : 0, on ? Math.abs(Math.sin(t * 53)) * 0.006 : 0, on ? Math.sin(t * 67) * 0.004 : 0)
  })
  // Contre la paroi du bassin, côté eau
  const pipeX = F_BASIN.maxX - 0.25
  return (
    <>
      <group position={[F_PUMP_MOTOR.x, F, F_PUMP_MOTOR.z]} rotation={[0, Math.PI / 2, 0]}>
        <group ref={shakeRef}>
          <FittedModel path={PUMP_MOTOR_PATH} height={MOTOR_HEIGHT} />
        </group>
      </group>
      <group position={[F_PUMP_BUTTON.x, F, F_PUMP_BUTTON.z]}>
        <group rotation={[0, Math.PI / 2, 0]}>
          <FittedModel path={PEDESTAL_PATH} height={PEDESTAL_HEIGHT} />
        </group>
        <IndustrialButton position={[0, PEDESTAL_HEIGHT, 0]} isHeld={isFDraining} />
      </group>
      <ModelBoundary name={PIPES_PATH}>
        {/* Du moteur au bord du bassin, puis à la verticale contre la paroi */}
        <PipePiece position={[pipeX + 0.98, F + 0.12, F_PUMP_MOTOR.z]} rotation={[0, 0, Math.PI / 2]} />
        <PipePiece position={[pipeX, F - 0.73, F_PUMP_MOTOR.z]} />
        <PipePiece position={[pipeX, F - 2.69, F_PUMP_MOTOR.z]} />
        <PipePiece position={[pipeX, F - 4.65, F_PUMP_MOTOR.z]} />
      </ModelBoundary>
    </>
  )
}

// --- Voyants (rouge → vert) -----------------------------------------------------------
const INDICATOR_RED = new THREE.Color('#ff2a12')
const INDICATOR_GREEN = new THREE.Color('#39ff5a')

function IndicatorModel({ isOn }: { isOn: () => boolean }) {
  const { scene } = useGLTF(INDICATOR_PATH)
  const { model, materials } = useMemo(() => {
    const model = fitModel(scene, { height: 0.3 })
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
      material.emissiveIntensity = 2
      mesh.material = material
      materials.push(material)
    })
    return { model, materials }
  }, [scene])
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  useFrame(() => {
    const color = isOn() ? INDICATOR_GREEN : INDICATOR_RED
    materials.forEach((material) => material.emissive.copy(color))
  })
  return <primitive object={model} />
}

function makeLabelTexture(text: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const c = canvas.getContext('2d')!
  c.fillStyle = '#1b1d1c'
  c.fillRect(0, 0, 512, 96)
  c.strokeStyle = '#d8c9a3'
  c.lineWidth = 6
  c.strokeRect(6, 6, 500, 84)
  c.fillStyle = '#e8dcb8'
  c.font = 'bold 46px Arial, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(text, 256, 50)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Voyant sur le mur du fond, au-dessus du tunnel, avec sa plaque
function WallIndicator({ at, label, isOn }: { at: { x: number; z: number }; label: string; isOn: () => boolean }) {
  const texture = useMemo(() => makeLabelTexture(label), [label])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <group position={[at.x, F_INDICATOR_Y, F_ROOM.maxZ - 0.02]} rotation={[0, Math.PI, 0]}>
      <ModelBoundary name={INDICATOR_PATH}>
        <IndicatorModel isOn={isOn} />
      </ModelBoundary>
      <mesh position={[0, -0.32, 0.01]}>
        <planeGeometry args={[1.6, 0.3]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
}

// Câbles (pack Poly Haven, voir WallCable) : de chaque voyant, le long du
// mur du fond jusqu'au coin, puis du mur latéral de son aile jusqu'à sa
// commande. Pompe : à l'Est, jusque derrière le moteur. Passerelle : à
// l'Ouest, puis au sol jusqu'au volet du quai.
const CABLE_Y = F_INDICATOR_Y + 0.05
const NORTH_FACE = F_ROOM.maxZ - 0.005
const EAST_FACE = F_ROOM.maxX - 0.005
const WEST_FACE = F_ROOM.minX + 0.005
const CORNER = 0.25
const DEVICE_Y = F + 0.35
const PUMP_CABLE: CableRun[] = [
  {
    normal: { x: 0, y: 0, z: -1 },
    points: [
      { x: F_PUMP_INDICATOR.x + 0.3, y: CABLE_Y, z: NORTH_FACE },
      { x: F_ROOM.maxX - CORNER, y: CABLE_Y, z: NORTH_FACE },
    ],
  },
  {
    normal: { x: -1, y: 0, z: 0 },
    points: [
      { x: EAST_FACE, y: CABLE_Y, z: F_ROOM.maxZ - CORNER },
      { x: EAST_FACE, y: CABLE_Y, z: F_PUMP_MOTOR.z },
      { x: EAST_FACE, y: DEVICE_Y, z: F_PUMP_MOTOR.z },
    ],
  },
]
const BRIDGE_CABLE: CableRun[] = [
  {
    normal: { x: 0, y: 0, z: -1 },
    points: [
      { x: F_BRIDGE_INDICATOR.x - 0.3, y: CABLE_Y, z: NORTH_FACE },
      { x: F_ROOM.minX + CORNER, y: CABLE_Y, z: NORTH_FACE },
    ],
  },
  {
    normal: { x: 1, y: 0, z: 0 },
    points: [
      { x: WEST_FACE, y: CABLE_Y, z: F_ROOM.maxZ - CORNER },
      { x: WEST_FACE, y: CABLE_Y, z: (F_BRIDGE.minZ + F_BRIDGE.maxZ) / 2 },
      { x: WEST_FACE, y: F + 0.2, z: (F_BRIDGE.minZ + F_BRIDGE.maxZ) / 2 },
    ],
  },
  {
    normal: { x: 0, y: 1, z: 0 },
    points: [
      { x: F_ROOM.minX + 0.2, y: F + 0.005, z: (F_BRIDGE.minZ + F_BRIDGE.maxZ) / 2 },
      { x: F_BRIDGE.minX - 0.25, y: F + 0.005, z: (F_BRIDGE.minZ + F_BRIDGE.maxZ) / 2 },
    ],
  },
]

// --- Passerelle : deux volets basculants (pont-levis), l'un sur le quai
// Ouest, l'autre sur l'îlot. Relevés à la verticale au départ, ils
// s'abaissent quand B3 est résolue ; on ne peut y marcher qu'une fois
// abaissés tous les deux.
const LEAF_LENGTH = (F_BRIDGE.maxX - F_BRIDGE.minX) / 2
const BRIDGE_WIDTH = F_BRIDGE.maxZ - F_BRIDGE.minZ
const BRIDGE_Z = (F_BRIDGE.minZ + F_BRIDGE.maxZ) / 2
const DECK_THICKNESS = 0.12
const BRIDGE_MID_X = (F_BRIDGE.minX + F_BRIDGE.maxX) / 2

function BridgeLeaf({ material, railMaterial }: { material: THREE.Material; railMaterial: THREE.Material }) {
  return (
    <>
      <mesh material={material} position={[LEAF_LENGTH / 2, -DECK_THICKNESS / 2, 0]}>
        <boxGeometry args={[LEAF_LENGTH, DECK_THICKNESS, BRIDGE_WIDTH]} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[0, 0, side * (BRIDGE_WIDTH / 2 - 0.04)]}>
          <mesh material={railMaterial} position={[LEAF_LENGTH / 2, 0.95, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.025, 0.025, LEAF_LENGTH, 8]} />
          </mesh>
          {[0.15, LEAF_LENGTH / 2, LEAF_LENGTH - 0.15].map((x) => (
            <mesh key={x} material={railMaterial} position={[x, 0.47, 0]}>
              <cylinderGeometry args={[0.022, 0.022, 0.95, 8]} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  )
}

function Bridge() {
  const westRef = useRef<THREE.Group>(null)
  const eastRef = useRef<THREE.Group>(null)
  const deckMaterial = useRustMaterial(LEAF_LENGTH / 0.5, BRIDGE_WIDTH / 0.5)
  const railMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#4b5155', metalness: 0.6, roughness: 0.45 }), [])
  useEffect(() => () => railMaterial.dispose(), [railMaterial])
  const progress = useRef(0)
  // null : rien encore déclaré (la première image ferme l'ouverture)
  const walkable = useRef<boolean | null>(null)
  const soundPlayed = useRef(false)
  useEffect(
    () => () => {
      removeGroundSurface('minus1-f-bridge')
      removeGroundSurface('minus1-f-island-gap')
    },
    [],
  )
  useFrame((_, delta) => {
    const deployed = isFBridgeDeployed()
    if (deployed && !soundPlayed.current) {
      soundPlayed.current = true
      playSluiceGate(volumeAt(BRIDGE_MID_X, BRIDGE_Z))
    }
    progress.current = deployed ? Math.min(1, progress.current + delta / F_BRIDGE_DEPLOY_TIME) : 0
    // Chute un peu lourde en fin de course
    const k = THREE.MathUtils.smoothstep(progress.current, 0, 1)
    const angle = (Math.PI / 2) * (1 - k)
    if (westRef.current) westRef.current.rotation.z = angle
    if (eastRef.current) eastRef.current.rotation.z = -angle
    const canWalk = progress.current >= 1
    if (canWalk !== walkable.current) {
      walkable.current = canWalk
      if (canWalk) {
        setGroundSurface('minus1-f-bridge', { bounds: F_BRIDGE, y: F_BRIDGE_DECK_Y, thickness: DECK_THICKNESS })
        removeGroundSurface('minus1-f-island-gap')
      } else {
        removeGroundSurface('minus1-f-bridge')
        setGroundSurface('minus1-f-island-gap', { bounds: ISLAND_GAP, y: ISLAND_WALL_TOP })
      }
    }
  })
  return (
    <>
      <group ref={westRef} position={[F_BRIDGE.minX, F_BRIDGE_DECK_Y, BRIDGE_Z]}>
        <BridgeLeaf material={deckMaterial} railMaterial={railMaterial} />
      </group>
      <group ref={eastRef} position={[F_BRIDGE.maxX, F_BRIDGE_DECK_Y, BRIDGE_Z]}>
        <group rotation={[0, Math.PI, 0]}>
          <BridgeLeaf material={deckMaterial} railMaterial={railMaterial} />
        </group>
      </group>
    </>
  )
}

// --- Levier de l'hélice, sur l'îlot ----------------------------------------------------
const LEVER_POST_HEIGHT = 1
const handleMaterial = new THREE.MeshStandardMaterial({ color: '#b3271c', roughness: 0.5 })
const rodMaterial = new THREE.MeshStandardMaterial({ color: '#4b5155', metalness: 0.6, roughness: 0.45 })

function PropellerLever() {
  const standing = useLocalStandingIn(F_ISLAND, F)
  const off = useFrameValue(isFPropellerOff)
  const armRef = useRef<THREE.Group>(null)
  const turn = useRef(0)
  useEffect(() => {
    const half = 0.24
    setCollider('minus1-f-lever', { minX: F_LEVER.x - half, maxX: F_LEVER.x + half, minZ: F_LEVER.z - half, maxZ: F_LEVER.z + half, topY: F + LEVER_POST_HEIGHT })
    return () => removeCollider('minus1-f-lever')
  }, [])
  useEffect(() => {
    if (!standing || off) return
    return registerInteractable({
      id: 'minus1-f-lever',
      x: F_LEVER.x,
      z: F_LEVER.z,
      maxDistance: F_CONTROL_DISTANCE,
      label: 'Couper l’hélice',
      onInteract: () => {
        cutFPropeller()
        // Un gros « clang » : l'Entité l'entend
        emitNoise(F_LEVER.x, F_LEVER.z, 'clang')
      },
    })
  }, [standing, off])
  useFrame((_, delta) => {
    turn.current = THREE.MathUtils.damp(turn.current, off ? 1 : 0, 8, delta)
    if (armRef.current) armRef.current.rotation.x = -0.65 + 1.3 * turn.current
  })
  return (
    <group position={[F_LEVER.x, F, F_LEVER.z]} rotation={[0, -Math.PI / 2, 0]}>
      <FittedModel path={PEDESTAL_PATH} height={LEVER_POST_HEIGHT} />
      <group ref={armRef} position={[0, LEVER_POST_HEIGHT + 0.02, 0]}>
        <mesh material={rodMaterial} position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.018, 0.022, 0.5, 8]} />
        </mesh>
        <mesh material={handleMaterial} position={[0, 0.52, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.03, 0.03, 0.18, 10]} />
        </mesh>
      </group>
      <mesh material={rodMaterial} position={[0, LEVER_POST_HEIGHT + 0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.035, 0.035, 0.12, 12]} />
      </mesh>
    </group>
  )
}

// --- Échelles ---------------------------------------------------------------------------
const LADDERS: PoolLadderDef[] = F_LADDERS.map(({ id, x, z, outward }) => ({ id, x, z, outward, topY: F, bottomY: T }))

// --- Logique : niveau, sons, bruit de la pompe, hélice mortelle, passage
// au niveau -2 ----------------------------------------------------------------------------

// Arrivée PROVISOIRE du passage au niveau -2 (le hub du -2 reste à faire) :
// on revient sur le quai d'entrée de la salle, face au bassin
const MINUS2_ARRIVAL_PLACEHOLDER = { ...fAt(10, 1.5), yaw: Math.PI }

function FLogic() {
  const pumpNoise = useRef(0)
  const propellerDeath = useRef(false)
  const lastPropellerOff = useRef(isFPropellerOff())
  useEffect(() => onFSolved(() => playPuzzleSolved()), [])
  useEffect(
    () =>
      subscribeF(() => {
        // Hélice coupée : le levier claque (chez les deux joueurs)
        const off = isFPropellerOff()
        if (off && !lastPropellerOff.current) {
          playLever()
          playValveClang(volumeAt(F_LEVER.x, F_LEVER.z, 30))
        }
        lastPropellerOff.current = off
      }),
    [],
  )
  useEffect(
    () => () => {
      setFPumpMotor(0)
      setFPropellerChurn(0)
    },
    [],
  )
  useFrame((_, delta) => {
    stepF(Math.min(delta, 0.1))

    // Moteur de la pompe : bruit répété (pour l'Entité), par celui qui la tient
    if (isFLocalDraining()) {
      pumpNoise.current += delta
      if (pumpNoise.current >= F_PUMP_NOISE_EVERY) {
        pumpNoise.current = 0
        emitNoise(F_PUMP_BUTTON.x, F_PUMP_BUTTON.z, 'pump')
      }
    } else {
      pumpNoise.current = F_PUMP_NOISE_EVERY
    }
    setFPumpMotor(isFDraining() ? volumeAt(F_PUMP_MOTOR.x, F_PUMP_MOTOR.z, 26) : 0)
    setFPropellerChurn(isFPropellerOff() ? 0 : volumeAt(F_TUNNEL_X, F_MOUTH_Z, 18))

    // Happé par l'hélice : passé la ligne des pales dans le tunnel, ou
    // plaqué par l'aspiration contre la bouche (à niveau haut, la bouche est
    // sous le nageur) ; il est alors tiré au fond, jusqu'aux pales
    if (isPlayerDead()) {
      propellerDeath.current = false
    } else if (!propellerDeath.current && !isFPropellerOff()) {
      const feet = localFeetY()
      const surface = waterSurfaceAt(playerPosition.x, playerPosition.z)
      const inWater = surface !== null && feet < surface - 0.3
      const inTunnel = feet < F_TUNNEL_TOP_Y && playerPosition.z > F_PROPELLER_DEATH_Z && inside(F_TUNNEL, playerPosition.x, playerPosition.z)
      const atMouth =
        inWater && Math.hypot(playerPosition.x - F_TUNNEL_X, playerPosition.z - F_MOUTH_Z) < F_PROPELLER_GRAB_RANGE
      if (inTunnel || atMouth) {
        propellerDeath.current = true
        const at = { x: playerPosition.x, z: playerPosition.z }
        startDrownDeath(0, at, () => F_PROPELLER)
        startDragTo({ x: F_TUNNEL_X, z: F_MOUTH_Z + 0.8, feetY: F_TUNNEL_AXIS_Y - 0.9 })
        playWaterGrab(1)
        playValveClang(0.8)
      }
    }

    // Le brouillard de l'escalier : passage au niveau -2
    if (
      isFSolved() &&
      !isPlayerDead() &&
      playerPosition.z > F_TRANSITION_Z &&
      inside(F_TUNNEL, playerPosition.x, playerPosition.z) &&
      localFeetY() < F_TUNNEL_TOP_Y
    ) {
      startFloorTransition(MINUS2_ARRIVAL_PLACEHOLDER)
    }
  })
  return null
}

export function PoolRoomF() {
  return (
    <>
      <Structure />
      <FWater />
      <Bonde />
      <Tunnel />
      <TunnelColliders />
      <Propeller />
      <StairFog />
      <Pump />
      <Bridge />
      <PropellerLever />
      <WallIndicator at={F_PUMP_INDICATOR} label="POMPE PRINCIPALE" isOn={isFPumpPowered} />
      <WallIndicator at={F_BRIDGE_INDICATOR} label="PASSERELLE" isOn={isFBridgeDeployed} />
      <WallCable runs={PUMP_CABLE} />
      <WallCable runs={BRIDGE_CABLE} />
      {LADDERS.map((ladder) => (
        <PoolLadder key={ladder.id} def={ladder} />
      ))}
      <VentDucts duct={F_DUCT} />
      <Entity66View entity={fEntity} attackBody="smiler" />
      <FLogic />
    </>
  )
}

useGLTF.preload(PUMP_MOTOR_PATH)
useGLTF.preload(INDICATOR_PATH)

// --- Debug ------------------------------------------------------------------------------
registerRoomDebug(['minus1-final'], 'A', 'Salle F : branches A et B considérées réussies (pompe alimentée, passerelle) (on/off)', () => {
  console.log(`[debug] F : branches ${toggleFDebugBranches() ? 'réussies' : 'rendues à leur vrai état'}`)
})
registerRoomDebug(['minus1-final'], 'B', 'Salle F : bassin vidé au seuil + hélice coupée (salle validée)', () => {
  debugSolveF()
  console.log('[debug] F : salle validée')
})
