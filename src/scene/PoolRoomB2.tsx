import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { FLOOR_Y, WALL_THICKNESS } from './dimensions'
import { TileStairs } from './TileStairs'
import { buildTiledBoxes, type TiledBox } from './tiledGeometry'
import { POOL_THEME } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { useWaterMaterial } from './waterMaterial'
import { setWaterVolume, removeWaterVolume } from './water'
import { setGroundSurface, removeGroundSurface } from './ground'
import { setCollider, removeCollider } from './colliders'
import { fitModel } from './fitModel'
import { FittedModel } from './FittedModel'
import { ModelBoundary } from './ModelBoundary'
import { tileTexture } from './textureUtils'
import { VentDucts } from './VentDucts'
import type { ZoneBounds } from './zoneConfig'
import {
  LAMP_PATH,
  PIPES_PATH,
  POWER_BOX_DEPTH,
  POWER_BOX_HEIGHT,
  POWER_BOX_PATH,
  PipePiece,
  PowerBoxModel,
  WallLampModel,
} from './PoolRoomB1'
import {
  B2,
  B2_BASIN,
  B2_CANAL_RECTS,
  B2_CANAL_Y,
  B2_DUCT,
  B2_EDGES,
  B2_EXIT_ARCH,
  B2_FUSE_BOX,
  B2_INLETS,
  B2_PLATFORM,
  B2_PLATFORM_Y,
  B2_SHALLOW_Y,
  B2_SLUICES,
  B2_STAIRS,
  B2_VALVE_COLORS,
  B2_VALVES,
  B2_WALL_FACES,
  B2_WATER_Y,
  FLOAT_RETURN_TIME,
  FLOAT_TAKE_DISTANCE,
  FUSE_INTERACT_DISTANCE,
  LEVER_INTERACT_DISTANCE,
  SLUICE_LENGTH,
  VALVE_HEIGHT,
  VALVE_INTERACT_DISTANCE,
  b2At,
  type SluiceDef,
} from '../gameplay/b2Config'
import {
  floatPosition,
  getB2Float,
  getFuseState,
  getGateTurn,
  isB2Solved,
  isCarryingFuse,
  isGateHeld,
  isValvePushing,
  onB2Float,
  onB2Valve,
  placeFuse,
  setLocalGate,
  stepB2,
  subscribeB2,
  takeFuse,
  toggleGhostGates,
  toggleGhostValves,
  turnValve,
} from '../gameplay/b2State'
import { b2Entity } from '../gameplay/b2EntityState'
import { Entity66View } from '../gameplay/Entity66'
import { registerInteractable } from '../interaction/interactionState'
import { registerRoomDebug } from '../debug/debugKeys'
import { emitNoise } from '../gameplay/noiseState'
import { getEyeHeight, isPlayerGrounded, playerPosition } from '../player/playerState'
import {
  playFloatSuction,
  playGrate,
  playLever,
  playPuzzleSolved,
  playSluiceGate,
  playValveClang,
  playWaterStep,
  setCanalFlow,
} from '../audio/soundManager'

// SALLE B2 du niveau -1 : la salle des pressions (voir b2Config pour le
// plan et l'énigme, b2State pour la logique, entity66State pour l'Entité).

const VALVE_PATH = '/models/props/valve.glb'
const PEDESTAL_PATH = '/models/props/pedestal.glb'
const FLOAT_PATH = '/models/props/float_container.glb'
const INDICATOR_PATH = '/models/props/wall_lamp.glb'
const CANAL_CENTER = b2At(7, 6)

// Hauteur des pieds du joueur local
function localFeetY() {
  return playerPosition.y - getEyeHeight()
}

// Vrai tant que les pieds du joueur local sont posés près de cette hauteur
// (on ne tourne pas une vanne depuis l'eau, ni un levier en nageant)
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

// Volume d'un son selon la distance au joueur
function volumeAt(x: number, z: number, reach = 22) {
  const distance = Math.hypot(playerPosition.x - x, playerPosition.z - z)
  return THREE.MathUtils.clamp(1 - (distance - 3) / reach, 0, 1)
}

// --- Structure ---------------------------------------------------------------------
// Tout le sol est creusé : des blocs carrelés jusqu'au sol inondé, sauf
// dans le canal ; l'estrade par-dessus ; le fond du canal ; les parois de
// la salle entre le sol inondé et le sol normal.

// Rectangles de `room` hors des `holes` (découpe en grille, puis cases
// voisines d'une même rangée fusionnées)
function rectsOutside(room: ZoneBounds, holes: ZoneBounds[]): ZoneBounds[] {
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
  const xs = [...new Set([room.minX, room.maxX, ...holes.flatMap((h) => [clamp(h.minX, room.minX, room.maxX), clamp(h.maxX, room.minX, room.maxX)])])].sort((a, b) => a - b)
  const zs = [...new Set([room.minZ, room.maxZ, ...holes.flatMap((h) => [clamp(h.minZ, room.minZ, room.maxZ), clamp(h.maxZ, room.minZ, room.maxZ)])])].sort((a, b) => a - b)
  const inHole = (x: number, z: number) => holes.some((h) => x > h.minX && x < h.maxX && z > h.minZ && z < h.maxZ)
  const result: ZoneBounds[] = []
  for (let j = 0; j < zs.length - 1; j++) {
    let start: number | null = null
    for (let i = 0; i < xs.length - 1; i++) {
      const free = !inHole((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)
      if (free && start === null) start = xs[i]
      if (!free && start !== null) {
        result.push({ minX: start, maxX: xs[i], minZ: zs[j], maxZ: zs[j + 1] })
        start = null
      }
    }
    if (start !== null) result.push({ minX: start, maxX: xs[xs.length - 1], minZ: zs[j], maxZ: zs[j + 1] })
  }
  return result
}

const FLOOR_RECTS = rectsOutside(B2_BASIN, B2_CANAL_RECTS)
const SKIN = 0.1
const SKIN_TOP = FLOOR_Y - 0.01
const B = B2_BASIN

function structureBoxes(): TiledBox[] {
  const box = (b: ZoneBounds, minY: number, maxY: number): TiledBox => ({ ...b, minY, maxY })
  return [
    ...FLOOR_RECTS.map((rect) => box(rect, B2_CANAL_Y, B2_SHALLOW_Y)),
    box(B2_PLATFORM, B2_SHALLOW_Y, B2_PLATFORM_Y),
    ...B2_CANAL_RECTS.map((rect) => box(rect, B2_CANAL_Y - 0.1, B2_CANAL_Y)),
    // Parois sous le niveau du sol (le mur de RoomShell commence au sol).
    // Leur dessus s'arrête juste sous le sol : sous les arches, il serait
    // sinon à la même hauteur que le sol de RoomShell (deux textures
    // superposées qui scintillent)
    box({ minX: B.minX, maxX: B.maxX, minZ: B.minZ - SKIN, maxZ: B.minZ }, B2_SHALLOW_Y, SKIN_TOP),
    box({ minX: B.minX, maxX: B.maxX, minZ: B.maxZ, maxZ: B.maxZ + SKIN }, B2_SHALLOW_Y, SKIN_TOP),
    box({ minX: B.minX - SKIN, maxX: B.minX, minZ: B.minZ, maxZ: B.maxZ }, B2_SHALLOW_Y, SKIN_TOP),
    box({ minX: B.maxX, maxX: B.maxX + SKIN, minZ: B.minZ, maxZ: B.maxZ }, B2_SHALLOW_Y, SKIN_TOP),
  ]
}

const WATER_ID = 'minus1-b2-water'
const CANAL_SHADE = new THREE.MeshBasicMaterial({ color: '#04100d', transparent: true, opacity: 0.62, depthWrite: false })

function Structure() {
  const geometry = useMemo(() => buildTiledBoxes(structureBoxes()), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useSkinMaterial(POOL_THEME.floor, 1, 1, CANAL_CENTER)
  const width = B.maxX - B.minX
  const length = B.maxZ - B.minZ
  const center = useMemo(() => ({ x: (B.minX + B.maxX) / 2, z: (B.minZ + B.maxZ) / 2 }), [])
  const waterMaterial = useWaterMaterial(width, length, center, 'murky')

  useEffect(() => {
    FLOOR_RECTS.forEach((rect, i) => setGroundSurface(`minus1-b2-floor-${i}`, { bounds: rect, y: B2_SHALLOW_Y }))
    setGroundSurface('minus1-b2-platform', { bounds: B2_PLATFORM, y: B2_PLATFORM_Y })
    setGroundSurface('minus1-b2-canal', { bounds: B, y: B2_CANAL_Y })
    setWaterVolume(WATER_ID, B, B2_WATER_Y)
    return () => {
      FLOOR_RECTS.forEach((_, i) => removeGroundSurface(`minus1-b2-floor-${i}`))
      removeGroundSurface('minus1-b2-platform')
      removeGroundSurface('minus1-b2-canal')
      removeWaterVolume(WATER_ID)
    }
  }, [])

  return (
    <>
      <mesh geometry={geometry} material={material} receiveShadow />
      {B2_STAIRS.map((stairs) => (
        <TileStairs key={stairs.id} def={stairs} lightAt={CANAL_CENTER} />
      ))}
      {/* Le canal, profond : l'eau y paraît beaucoup plus sombre (on voit où
          il ne faut pas marcher) */}
      {B2_CANAL_RECTS.map((rect, i) => (
        <mesh
          key={i}
          position={[(rect.minX + rect.maxX) / 2, B2_WATER_Y - 0.01, (rect.minZ + rect.maxZ) / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={CANAL_SHADE}
          renderOrder={1}
        >
          <planeGeometry args={[rect.maxX - rect.minX, rect.maxZ - rect.minZ]} />
        </mesh>
      ))}
      <mesh position={[center.x, B2_WATER_Y, center.z]} rotation={[-Math.PI / 2, 0, 0]} material={waterMaterial} renderOrder={2}>
        <planeGeometry args={[width, length, Math.ceil(width / 0.3), Math.ceil(length / 0.3)]} />
      </mesh>
    </>
  )
}

// --- Repères de couleur ----------------------------------------------------------
// Plaque peinte : le numéro de la vanne sur sa couleur
function makePlateTexture(index: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = B2_VALVE_COLORS[index]
    context.fillRect(0, 0, 128, 128)
    context.strokeStyle = 'rgba(20,18,14,0.85)'
    context.lineWidth = 8
    context.strokeRect(6, 6, 116, 116)
    context.fillStyle = '#f2ead8'
    context.font = 'bold 88px sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(String(index + 1), 64, 70)
    // Usure
    for (let i = 0; i < 40; i++) {
      context.fillStyle = `rgba(30,25,18,${0.08 + Math.random() * 0.15})`
      context.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 6, 2 + Math.random() * 4)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function usePlateMaterials() {
  const materials = useMemo(
    () => B2_VALVE_COLORS.map((_, i) => new THREE.MeshLambertMaterial({ map: makePlateTexture(i) })),
    [],
  )
  useEffect(
    () => () =>
      materials.forEach((material) => {
        material.map?.dispose()
        material.dispose()
      }),
    [materials],
  )
  return materials
}

const bandMaterials = B2_VALVE_COLORS.map((color) => new THREE.MeshLambertMaterial({ color }))

// --- Vannes (joueur A, sur l'estrade) -----------------------------------------------
const WHEEL_NODE = 'valve_wheel'
const WHEEL_SPIN_SPEED = 4

function ValveModel({ index }: { index: number }) {
  const { scene } = useGLTF(VALVE_PATH)
  const model = useMemo(() => fitModel(scene, { height: VALVE_HEIGHT }), [scene])
  const wheelRef = useRef<THREE.Object3D | null>(null)
  useEffect(() => {
    wheelRef.current = model.getObjectByName(WHEEL_NODE) ?? null
  }, [model])
  useFrame((_, delta) => {
    if (wheelRef.current && isValvePushing(index)) wheelRef.current.rotation.y += WHEEL_SPIN_SPEED * delta
  })
  return <primitive object={model} />
}

function Valve({ index, plate }: { index: number; plate: THREE.Material }) {
  const valve = B2_VALVES[index]
  const onPlatform = useLocalFeetNear(B2_PLATFORM_Y, 0.25)
  useEffect(() => {
    const half = 0.2
    setCollider(`minus1-b2-valve-${index}`, { minX: valve.x - half, maxX: valve.x + half, minZ: valve.z - half, maxZ: valve.z + half, topY: B2_PLATFORM_Y + VALVE_HEIGHT })
    return () => removeCollider(`minus1-b2-valve-${index}`)
  }, [index, valve])
  useEffect(() => {
    if (!onPlatform) return
    return registerInteractable({
      id: `minus1-b2-valve-${index}`,
      x: valve.x,
      z: valve.z,
      maxDistance: VALVE_INTERACT_DISTANCE,
      label: `Tourner la vanne ${index + 1}`,
      onInteract: () => turnValve(index),
    })
  }, [onPlatform, index, valve])
  return (
    <group position={[valve.x, B2_PLATFORM_Y, valve.z]}>
      <ModelBoundary name={VALVE_PATH}>
        <ValveModel index={index} />
      </ModelBoundary>
      {/* Bague peinte et plaque numérotée, tournée vers celui qui la manœuvre (sud) */}
      <mesh material={bandMaterials[index]} position={[0, 0.3, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.1, 0.025, 8, 24]} />
      </mesh>
      <group position={[0, 0.02, -0.32]} rotation={[0, Math.PI, 0]}>
        <mesh material={plate} position={[0, 0.28, 0]} rotation={[-0.35, 0, 0]}>
          <planeGeometry args={[0.2, 0.2]} />
        </mesh>
        <mesh position={[0, 0.13, 0.03]}>
          <boxGeometry args={[0.03, 0.26, 0.03]} />
          <meshLambertMaterial color="#4a4d4f" />
        </mesh>
      </group>
    </group>
  )
}

// --- Arrivées d'eau (une par portion du canal) --------------------------------------
const STREAM_RADIUS = 0.08
const SPOUT_Y = FLOOR_Y + 0.45

function Inlet({ index, plate, streamMaterial }: { index: number; plate: THREE.Material; streamMaterial: THREE.Material }) {
  const inlet = B2_INLETS[index]
  const streamRef = useRef<THREE.Mesh>(null)
  const yaw = Math.atan2(inlet.out.x, inlet.out.z)
  useEffect(() => {
    const half = 0.16
    setCollider(`minus1-b2-inlet-${index}`, { minX: inlet.x - half, maxX: inlet.x + half, minZ: inlet.z - half, maxZ: inlet.z + half })
    return () => removeCollider(`minus1-b2-inlet-${index}`)
  }, [index, inlet])
  useFrame(({ clock }) => {
    const stream = streamRef.current
    if (!stream) return
    stream.visible = isValvePushing(index)
    stream.scale.x = 1 + 0.1 * Math.sin(clock.elapsedTime * 23 + index)
  })
  const streamLength = SPOUT_Y - B2_WATER_Y
  return (
    <group position={[inlet.x, 0, inlet.z]} rotation={[0, yaw, 0]}>
      <ModelBoundary name={PIPES_PATH}>
        {/* Colonne qui sort de l'eau, coudée vers le canal */}
        <PipePiece position={[0, B2_SHALLOW_Y + 0.98, 0]} />
        <group position={[0, SPOUT_Y, 0.25]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.25, 1]}>
          <PipePiece position={[0, 0, 0]} />
        </group>
      </ModelBoundary>
      <mesh material={bandMaterials[index]} position={[0, FLOOR_Y + 0.95, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.13, 0.03, 8, 24]} />
      </mesh>
      <mesh material={plate} position={[0, FLOOR_Y + 1.25, 0.14]}>
        <planeGeometry args={[0.24, 0.24]} />
      </mesh>
      {/* Le jet qui tombe dans le canal tant que la vanne pousse */}
      <mesh ref={streamRef} position={[0, SPOUT_Y - streamLength / 2, 0.52]} material={streamMaterial} renderOrder={3}>
        <cylinderGeometry args={[STREAM_RADIUS, STREAM_RADIUS * 1.5, streamLength, 12, 1, true]} />
      </mesh>
    </group>
  )
}

// --- Portes-écluses et leviers (joueur B) ------------------------------------------
const RUST_TEXTURES = ['/textures/grate/rusty_metal_color.jpg', '/textures/grate/rusty_metal_normal.jpg', '/textures/grate/rusty_metal_roughness.jpg']

// Acier rouillé (comme les grilles de l'énigme 3 et de A2), répété tous les 0,5 m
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

const GATE_BOTTOM = B2_CANAL_Y + 0.05
const GATE_TOP = FLOOR_Y + 0.3

function Sluice({ def }: { def: SluiceDef }) {
  const plateRef = useRef<THREE.Group>(null)
  const material = useRustMaterial(SLUICE_LENGTH / 0.5, (GATE_TOP - GATE_BOTTOM) / 0.5)
  useFrame(() => {
    const plate = plateRef.current
    if (!plate) return
    const turn = getGateTurn(def.index)
    const angle = def.restAngle + (def.heldAngle - def.restAngle) * turn
    // Direction (cos, sin) dans le plan (x, z) : rotation Y de -angle
    plate.rotation.y = -angle
  })
  const height = GATE_TOP - GATE_BOTTOM
  return (
    <group position={[def.pivot.x, 0, def.pivot.z]}>
      <group ref={plateRef}>
        <mesh material={material} position={[SLUICE_LENGTH / 2 - 0.02, GATE_BOTTOM + height / 2, 0]}>
          <boxGeometry args={[SLUICE_LENGTH - 0.06, height, 0.06]} />
        </mesh>
        {/* Renforts horizontaux */}
        {[0.25, 0.75].map((k) => (
          <mesh key={k} material={material} position={[SLUICE_LENGTH / 2 - 0.02, GATE_BOTTOM + height * k + 0.4, 0]}>
            <boxGeometry args={[SLUICE_LENGTH - 0.06, 0.06, 0.1]} />
          </mesh>
        ))}
      </group>
      {/* Axe de pivot */}
      <mesh position={[0, (GATE_BOTTOM + FLOOR_Y + 0.55) / 2, 0]}>
        <cylinderGeometry args={[0.05, 0.05, FLOOR_Y + 0.55 - GATE_BOTTOM, 12]} />
        <meshStandardMaterial color="#3c4246" metalness={0.6} roughness={0.5} />
      </mesh>
      <mesh position={[0, FLOOR_Y + 0.57, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.06, 16]} />
        <meshStandardMaterial color="#8e2a20" metalness={0.4} roughness={0.6} />
      </mesh>
    </group>
  )
}

// Levier : un poteau (le pupitre des énigmes précédentes) et une longue
// poignée rouge qui bascule vers l'avant tant qu'on la tient
const LEVER_POST_HEIGHT = 1.0
const handleMaterial = new THREE.MeshStandardMaterial({ color: '#b3271c', roughness: 0.5 })
const rodMaterial = new THREE.MeshStandardMaterial({ color: '#4b5155', metalness: 0.6, roughness: 0.45 })

function Lever({ def }: { def: SluiceDef }) {
  const { lever, index } = def
  const armRef = useRef<THREE.Group>(null)
  const standing = useLocalFeetNear(B2_SHALLOW_Y, 0.3)
  useEffect(() => {
    const half = 0.24
    setCollider(`minus1-b2-lever-${index}`, { minX: lever.x - half, maxX: lever.x + half, minZ: lever.z - half, maxZ: lever.z + half, topY: B2_SHALLOW_Y + LEVER_POST_HEIGHT })
    return () => removeCollider(`minus1-b2-lever-${index}`)
  }, [index, lever])
  useEffect(() => {
    if (!standing) return
    return registerInteractable({
      id: `minus1-b2-lever-${index}`,
      x: lever.x,
      z: lever.z,
      maxDistance: LEVER_INTERACT_DISTANCE,
      label: 'Maintenir : porte-écluse',
      onInteract: () => setLocalGate(index, true),
      onRelease: () => setLocalGate(index, false),
    })
  }, [standing, index, lever])
  useFrame(() => {
    const arm = armRef.current
    if (arm) arm.rotation.x = -0.65 + 1.3 * getGateTurn(index)
  })
  return (
    <group position={[lever.x, B2_SHALLOW_Y, lever.z]} rotation={[0, lever.yaw, 0]}>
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

// --- Grilles d'aspiration des culs-de-sac -------------------------------------------
function Intake({ x, z, yaw }: { x: number; z: number; yaw: number }) {
  const material = useRustMaterial(1.6, 1.6)
  const top = B2_SHALLOW_Y - 0.15
  const bottom = B2_CANAL_Y + 0.15
  const height = top - bottom
  return (
    <group position={[x, (top + bottom) / 2, z]} rotation={[0, yaw, 0]}>
      <mesh position={[0, 0, 0.005]}>
        <planeGeometry args={[0.8, height]} />
        <meshBasicMaterial color="#050708" />
      </mesh>
      {[-0.3, -0.15, 0, 0.15, 0.3].map((u) => (
        <mesh key={u} material={material} position={[u, 0, 0.03]}>
          <boxGeometry args={[0.035, height, 0.035]} />
        </mesh>
      ))}
    </group>
  )
}

// --- Flotteur ------------------------------------------------------------------------
// Bac industriel bleu (Poly Haven) : couvercles fermés pendant le trajet,
// ouverts à l'arrivée sur le fusible
const FLOAT_SCALE = 1.3
const FLOAT_SINK = 0.2
const LID_NODES = ['industrial_pastic_container_lid_a', 'industrial_pastic_container_lid_b']
const fusePosition = { x: 0, z: 0, dirX: 0, dirZ: 1 }

function Fuse() {
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.028, 0.028, 0.13, 14]} />
        <meshStandardMaterial color="#e9e3d2" roughness={0.6} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.075, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.032, 0.032, 0.035, 14]} />
          <meshStandardMaterial color="#b98d3a" metalness={0.8} roughness={0.35} />
        </mesh>
      ))}
    </group>
  )
}

function FloatModel() {
  const { scene } = useGLTF(FLOAT_PATH)
  const { model, lids } = useMemo(() => {
    const model = scene.clone(true)
    const lids = LID_NODES.map((name) => {
      const node = model.getObjectByName(name)
      // Le modèle est livré couvercles ouverts : c'est l'angle « ouvert »
      return node ? { node, open: node.quaternion.clone() } : null
    }).filter((lid): lid is { node: THREE.Object3D; open: THREE.Quaternion } => lid !== null)
    return { model, lids }
  }, [scene])
  const closed = useMemo(() => new THREE.Quaternion(), [])
  const groupRef = useRef<THREE.Group>(null)
  const fuseRef = useRef<THREE.Group>(null)
  const openAmount = useRef(0)

  useFrame(({ clock }, delta) => {
    const group = groupRef.current
    if (!group) return
    const float = getB2Float()
    floatPosition(fusePosition)
    const t = clock.elapsedTime
    let y = B2_WATER_Y - FLOAT_SINK + 0.02 * Math.sin(t * 1.7)
    if (float.gone > 0) {
      // Aspiré : il plonge vers la grille, puis disparaît
      const sunk = FLOAT_RETURN_TIME - float.gone
      y -= Math.min(1.4, sunk * 2)
      if (sunk > 0.7) y = -50
    }
    group.position.set(fusePosition.x, y, fusePosition.z)
    group.rotation.set(0.03 * Math.sin(t * 1.3), Math.atan2(fusePosition.dirX, fusePosition.dirZ), 0.04 * Math.sin(t * 1.1 + 1))
    // Couvercles : ouverts une fois arrivé
    openAmount.current = THREE.MathUtils.damp(openAmount.current, float.docked ? 1 : 0, 3, delta)
    for (const lid of lids) lid.node.quaternion.slerpQuaternions(closed, lid.open, openAmount.current)
    if (fuseRef.current) fuseRef.current.visible = float.docked && getFuseState() === 'float'
  })

  return (
    <group ref={groupRef}>
      <primitive object={model} scale={FLOAT_SCALE} />
      <group ref={fuseRef} position={[0, 0.3 * FLOAT_SCALE, 0]} visible={false}>
        <Fuse />
      </group>
    </group>
  )
}

function FloatPickup() {
  const [available, setAvailable] = useState(false)
  useEffect(
    () =>
      subscribeB2(() => {
        setAvailable(getB2Float().docked && getFuseState() === 'float')
      }),
    [],
  )
  useEffect(() => {
    if (!available) return
    const end = B2_EDGES.p3.to
    return registerInteractable({
      id: 'minus1-b2-float',
      x: end.x,
      z: end.z,
      maxDistance: FLOAT_TAKE_DISTANCE,
      label: 'Prendre le fusible',
      onInteract: () => {
        takeFuse()
        playLever()
      },
    })
  }, [available])
  return null
}

// --- Coffret à fusible et grille de sortie ------------------------------------------
const INDICATOR_RED = new THREE.Color('#ff2a12')
const INDICATOR_GREEN = new THREE.Color('#39ff5a')

function IndicatorModel() {
  const { scene } = useGLTF(INDICATOR_PATH)
  const { model, materials } = useMemo(() => {
    const model = fitModel(scene, { height: 0.26 })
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
    const color = isB2Solved() ? INDICATOR_GREEN : INDICATOR_RED
    materials.forEach((material) => material.emissive.copy(color))
  })
  return <primitive object={model} />
}

function FuseBox() {
  const [carrying, setCarrying] = useState(false)
  useEffect(() => subscribeB2(() => setCarrying(isCarryingFuse())), [])
  const { x, z, y } = B2_FUSE_BOX
  useEffect(() => {
    setCollider('minus1-b2-fuse-box', { minX: x, maxX: x + POWER_BOX_DEPTH, minZ: z - 0.3, maxZ: z + 0.3, topY: y + POWER_BOX_HEIGHT })
    return () => removeCollider('minus1-b2-fuse-box')
  }, [x, z, y])
  useEffect(() => {
    if (!carrying) return
    return registerInteractable({
      id: 'minus1-b2-fuse-box',
      x: x + 0.3,
      z,
      maxDistance: FUSE_INTERACT_DISTANCE,
      label: 'Brancher le fusible',
      onInteract: () => placeFuse(),
    })
  }, [carrying, x, z])
  return (
    // Face avant tournée vers la salle (+X)
    <group position={[x, y, z]} rotation={[0, Math.PI / 2, 0]}>
      <ModelBoundary name={POWER_BOX_PATH}>
        <PowerBoxModel />
      </ModelBoundary>
      <group position={[0, POWER_BOX_HEIGHT + 0.08, 0.05]}>
        <ModelBoundary name={INDICATOR_PATH}>
          <IndicatorModel />
        </ModelBoundary>
      </group>
    </group>
  )
}

// Grille de sortie : barreaux rouillés dans l'épaisseur du mur Ouest, qui
// remontent dans le mur une fois le fusible branché
const EXIT_BAR_SPACING = 0.16
const EXIT_HEIGHT = 3.6
const EXIT_RISE_SPEED = 0.8

function ExitGrille() {
  const groupRef = useRef<THREE.Group>(null)
  const material = useRustMaterial(1, EXIT_HEIGHT / 0.5)
  const crossMaterial = useRustMaterial((B2_EXIT_ARCH.to - B2_EXIT_ARCH.from) / 0.5, 1)
  const x = B2.minX
  const width = B2_EXIT_ARCH.to - B2_EXIT_ARCH.from
  const center = (B2_EXIT_ARCH.from + B2_EXIT_ARCH.to) / 2
  const bars = useMemo(() => {
    const count = Math.floor(width / EXIT_BAR_SPACING)
    return Array.from({ length: count }, (_, i) => -width / 2 + (i + 0.5) * (width / count))
  }, [width])
  const blocking = useRef(false)
  useEffect(() => () => removeCollider('minus1-b2-exit-grille'), [])
  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    const open = isB2Solved()
    // Elle monte doucement une fois le fusible branché (fermée d'office sinon)
    group.position.y = open ? Math.min(EXIT_HEIGHT, group.position.y + EXIT_RISE_SPEED * delta) : 0
    const shouldBlock = group.position.y < 2
    if (shouldBlock !== blocking.current) {
      blocking.current = shouldBlock
      if (shouldBlock) {
        setCollider('minus1-b2-exit-grille', { minX: x - WALL_THICKNESS / 2, maxX: x + WALL_THICKNESS / 2, minZ: B2_EXIT_ARCH.from, maxZ: B2_EXIT_ARCH.to })
      } else {
        removeCollider('minus1-b2-exit-grille')
      }
    }
  })
  return (
    <group ref={groupRef}>
      <group position={[x, FLOOR_Y, center]}>
        {bars.map((u) => (
          <mesh key={u} material={material} position={[0, EXIT_HEIGHT / 2, u]}>
            <cylinderGeometry args={[0.022, 0.022, EXIT_HEIGHT, 8]} />
          </mesh>
        ))}
        {[0.15, 1.2, 2.3].map((h) => (
          <mesh key={h} material={crossMaterial} position={[0, h, 0]}>
            <boxGeometry args={[0.05, 0.06, width]} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

// --- Décor ------------------------------------------------------------------------------
const LAMP_Y = FLOOR_Y + 2.3
const F = B2_WALL_FACES
const LAMPS = [
  { x: B2.minX + 2.4, z: F.south, yaw: 0, flicker: false },
  { x: F.east, z: B2.minZ + 8.5, yaw: -Math.PI / 2, flicker: true },
  { x: B2.minX + 7, z: F.north, yaw: Math.PI, flicker: false },
]

// Une conduite le long du mur sud, au-dessus de l'estrade (d'où partent les
// vannes), et une colonne qui plonge dans l'eau
const PIPE_Y = FLOOR_Y + 2.9
function Pipes() {
  return (
    <ModelBoundary name={PIPES_PATH}>
      {[0, 1, 2, 3].map((i) => (
        <PipePiece key={i} position={[B2.minX + 4.3 + 0.98 + i * 1.96, PIPE_Y, B2.minZ + 0.22]} rotation={[0, 0, Math.PI / 2]} />
      ))}
      <PipePiece position={[B2.minX + 4.2, PIPE_Y - 0.98, B2.minZ + 0.22]} />
      <PipePiece position={[B2.minX + 4.2, PIPE_Y - 2.94, B2.minZ + 0.22]} />
    </ModelBoundary>
  )
}

function Lamps() {
  return (
    <>
      {LAMPS.map((lamp, i) => (
        <group key={i} position={[lamp.x, LAMP_Y, lamp.z]} rotation={[0, lamp.yaw, 0]}>
          <ModelBoundary name={LAMP_PATH}>
            <WallLampModel flicker={lamp.flicker} />
          </ModelBoundary>
        </group>
      ))}
    </>
  )
}

// --- Logique et sons ------------------------------------------------------------------
const point = { x: 0, z: 0, dirX: 0, dirZ: 0 }

function B2Logic() {
  // Vanne tournée : coup de bélier (et bruit, pour l'Entité, par celui qui
  // l'a tournée)
  useEffect(
    () =>
      onB2Valve((index, local) => {
        const valve = B2_VALVES[index]
        playValveClang(volumeAt(valve.x, valve.z, 30))
        if (local) emitNoise(valve.x, valve.z, 'clang')
      }),
    [],
  )
  useEffect(
    () =>
      onB2Float((event) => {
        floatPosition(point)
        if (event === 'sucked') playFloatSuction(volumeAt(point.x, point.z))
        else if (event === 'returned') playWaterStep(0.8 * volumeAt(B2_EDGES.p1.from.x, B2_EDGES.p1.from.z))
        else if (event === 'docked') playLever()
      }),
    [],
  )
  // Portes-écluses qui pivotent ; grille de sortie qui se lève
  const gates = useRef([false, false])
  const solved = useRef(isB2Solved())
  useEffect(
    () =>
      subscribeB2(() => {
        B2_SLUICES.forEach((sluice, i) => {
          const held = isGateHeld(i)
          if (held !== gates.current[i]) {
            gates.current[i] = held
            playSluiceGate(volumeAt(sluice.pivot.x, sluice.pivot.z))
          }
        })
        if (isB2Solved() && !solved.current) {
          solved.current = true
          playGrate()
          playPuzzleSolved()
        }
      }),
    [],
  )
  useEffect(() => () => setCanalFlow(0), [])
  useFrame((_, delta) => {
    // Fantôme A (debug) : prudent comme un vrai joueur, il ne touche pas
    // aux vannes pendant que l'Entité secoue une grille ou fixe la salle
    stepB2(delta, (index) => {
      if (b2Entity.phase === 'rattle' || b2Entity.phase === 'peek' || b2Entity.phase === 'attack') return false
      turnValve(index)
      return true
    })
    // Les portes du fantôme ne passent pas par les événements
    B2_SLUICES.forEach((sluice, i) => {
      const held = isGateHeld(i)
      if (held !== gates.current[i]) {
        gates.current[i] = held
        playSluiceGate(volumeAt(sluice.pivot.x, sluice.pivot.z))
      }
    })
    let flow = 0
    B2_INLETS.forEach((inlet, i) => {
      if (isValvePushing(i)) flow = Math.max(flow, volumeAt(inlet.x, inlet.z, 14))
    })
    setCanalFlow(flow)
  })
  return null
}

export function PoolRoomB2() {
  const plates = usePlateMaterials()
  const streamMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#b9c9b4', transparent: true, opacity: 0.6, roughness: 0.15, depthWrite: false }),
    [],
  )
  useEffect(() => () => streamMaterial.dispose(), [streamMaterial])
  return (
    <>
      <Structure />
      {B2_VALVES.map((valve) => (
        <Valve key={valve.index} index={valve.index} plate={plates[valve.index]} />
      ))}
      {B2_INLETS.map((inlet) => (
        <Inlet key={inlet.index} index={inlet.index} plate={plates[inlet.index]} streamMaterial={streamMaterial} />
      ))}
      {B2_SLUICES.map((sluice) => (
        <Sluice key={sluice.index} def={sluice} />
      ))}
      {B2_SLUICES.map((sluice) => (
        <Lever key={sluice.index} def={sluice} />
      ))}
      <Intake x={B2_EDGES.d1.to.x} z={B2_EDGES.d1.to.z - 0.45} yaw={0} />
      <Intake x={B2_EDGES.d2.to.x - 0.45} z={B2_EDGES.d2.to.z} yaw={Math.PI / 2} />
      <ModelBoundary name={FLOAT_PATH}>
        <FloatModel />
      </ModelBoundary>
      <FloatPickup />
      <FuseBox />
      <ExitGrille />
      <VentDucts duct={B2_DUCT} />
      <Entity66View entity={b2Entity} attackBody="smiler" />
      <Pipes />
      <Lamps />
      <B2Logic />
    </>
  )
}

useGLTF.preload(VALVE_PATH)
useGLTF.preload(FLOAT_PATH)
useGLTF.preload(INDICATOR_PATH)

// --- Debug : jouer un côté, un fantôme joue l'autre --------------------------------
registerRoomDebug(['minus1-b2'], 'A', 'Salle B2 : jouer côté A (vannes) — un fantôme tient les portes-écluses au passage du flotteur (on/off)', () => {
  console.log(`[debug] B2 : fantôme des portes-écluses ${toggleGhostGates() ? 'activé' : 'retiré'}`)
})
registerRoomDebug(['minus1-b2'], 'B', 'Salle B2 : jouer côté B (écluses) — un fantôme tourne les vannes (on/off)', () => {
  console.log(`[debug] B2 : fantôme des vannes ${toggleGhostValves() ? 'activé' : 'retiré'}`)
})
