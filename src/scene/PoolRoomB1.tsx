import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLOOR_Y, POOL_ROOM_HEIGHT } from './dimensions'
import { PoolBasin } from './PoolBasin'
import { TileStairs } from './TileStairs'
import { RoundPillars } from './RoundPillars'
import { POOL_PILLAR_RADIUS, MINUS1_SIDE_ARCH } from './poolConfig'
import { setCollider, removeCollider } from './colliders'
import { fitModel } from './fitModel'
import { getEnvironmentMap } from './skinMaterial'
import { ModelBoundary } from './ModelBoundary'
import { getZoneBounds } from './zoneConfig'
import { B1, B1_BASIN, B1_BOTTOM_Y, B1_DUCT, B1_EXIT_ARCH, B1_PILLARS, B1_STAIRS, B1_WALL_FACES, B1_WATER_Y } from '../gameplay/b1Config'
import { Entity66View } from '../gameplay/Entity66'
import { b1Entity } from '../gameplay/b1EntityState'
import { VentDucts } from './VentDucts'
import { setWaterDrip } from '../audio/soundManager'
import { playerPosition } from '../player/playerState'

// SALLE B1 du niveau -1 : la salle des piliers inondée (voir b1Config pour
// le plan). Ce fichier dessine le décor ; l'Entité 66 et ses grilles sont
// dans gameplay/Entity66.

const F = B1_WALL_FACES

// --- Traces d'humidité ----------------------------------------------------------------
// Une bande sombre qui s'efface vers le haut, au ras de l'eau, sur les murs
// et le pied des piliers : l'eau est là depuis longtemps.
const STAIN_HEIGHT = 0.7

function makeStainTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (context) {
    // alphaMap : lu dans le canal vert (blanc = opaque)
    const gradient = context.createLinearGradient(0, 64, 0, 0)
    gradient.addColorStop(0, 'rgb(255,255,255)')
    gradient.addColorStop(0.18, 'rgb(225,225,225)')
    gradient.addColorStop(0.3, 'rgb(140,140,140)')
    gradient.addColorStop(0.65, 'rgb(45,45,45)')
    gradient.addColorStop(1, 'rgb(0,0,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 4, 64)
  }
  return new THREE.CanvasTexture(canvas)
}

function Stains() {
  const { geometry, material } = useMemo(() => {
    const y = B1_WATER_Y - 0.03 + STAIN_HEIGHT / 2
    const parts: THREE.BufferGeometry[] = []
    const band = (length: number, x: number, z: number, yaw: number) =>
      parts.push(new THREE.PlaneGeometry(length, STAIN_HEIGHT).rotateY(yaw).translate(x, y, z))
    // Murs (moins les arches)
    const inset = 0.004
    band(F.east - F.west, (F.west + F.east) / 2, F.south + inset, 0)
    band(F.east - F.west, (F.west + F.east) / 2, F.north - inset, Math.PI)
    const sideBands = (x: number, yaw: number, gap: { from: number; to: number }) => {
      ;[
        [F.south, gap.from],
        [gap.to, F.north],
      ].forEach(([from, to]) => {
        if (to > from) band(to - from, x, (from + to) / 2, yaw)
      })
    }
    sideBands(F.west + inset, Math.PI / 2, B1_EXIT_ARCH)
    sideBands(F.east - inset, -Math.PI / 2, MINUS1_SIDE_ARCH)
    // Piliers
    for (const pillar of B1_PILLARS) {
      parts.push(
        new THREE.CylinderGeometry(POOL_PILLAR_RADIUS + 0.004, POOL_PILLAR_RADIUS + 0.004, STAIN_HEIGHT, 32, 1, true).translate(
          pillar.x,
          y,
          pillar.z,
        ),
      )
    }
    const geometry = mergeGeometries(parts.map((part) => part.toNonIndexed()))
    parts.forEach((part) => part.dispose())
    const material = new THREE.MeshLambertMaterial({
      color: '#3b311c',
      opacity: 0.85,
      alphaMap: makeStainTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    return { geometry, material }
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.alphaMap?.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  return <mesh geometry={geometry} material={material} renderOrder={1} />
}

// --- Décor technique ----------------------------------------------------------------
// Coffrets électriques fixés au mur nord, au-dessus de l'eau
export const POWER_BOX_PATH = '/models/props/power_box.glb'
export const POWER_BOX_HEIGHT = 0.75
export const POWER_BOX_DEPTH = 0.17
const POWER_BOX_Y = FLOOR_Y + 1.05
// Tôle peinte gris clair : sans reflets d'environnement elle paraît noire,
// mais avec trop de reflets elle ressort presque blanche, comme éclairée à
// part, dans cette salle sombre. Reflets faibles et peinture ternie.
const POWER_BOX_ENV_INTENSITY = 0.55
const POWER_BOX_TINT = new THREE.Color('#b9b4a6')

export function PowerBoxModel() {
  const gl = useThree((state) => state.gl)
  const { scene } = useGLTF(POWER_BOX_PATH)
  const { model, materials } = useMemo(() => {
    const model = fitModel(scene, { height: POWER_BOX_HEIGHT })
    // Fond du coffret contre le mur (repère : +Z vers la salle)
    model.position.z += POWER_BOX_DEPTH / 2
    const materials: THREE.MeshStandardMaterial[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const material = (mesh.material as THREE.MeshStandardMaterial).clone()
      material.envMap = getEnvironmentMap(gl)
      material.envMapIntensity = POWER_BOX_ENV_INTENSITY
      material.color.copy(POWER_BOX_TINT)
      mesh.material = material
      materials.push(material)
    })
    return { model, materials }
  }, [scene, gl])
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  return <primitive object={model} />
}
const POWER_BOXES = [B1.minX + 5.9, B1.minX + 6.9, B1.minX + 7.9]

function PowerBoxes() {
  useEffect(() => {
    POWER_BOXES.forEach((x, i) =>
      setCollider(`minus1-b1-power-box-${i}`, {
        minX: x - 0.4,
        maxX: x + 0.4,
        minZ: B1.maxZ - POWER_BOX_DEPTH,
        maxZ: B1.maxZ,
        topY: POWER_BOX_Y + POWER_BOX_HEIGHT,
      }),
    )
    return () => POWER_BOXES.forEach((_, i) => removeCollider(`minus1-b1-power-box-${i}`))
  }, [])
  return (
    <>
      {POWER_BOXES.map((x) => (
        // Face avant tournée vers la salle (-Z)
        <group key={x} position={[x, POWER_BOX_Y, B1.maxZ]} rotation={[0, Math.PI, 0]}>
          <ModelBoundary name={POWER_BOX_PATH}>
            <PowerBoxModel />
          </ModelBoundary>
        </group>
      ))}
    </>
  )
}

// Tuyaux (pack « Modular Industrial Pipes », déjà utilisé en A2) : une
// conduite horizontale le long du mur sud, et une colonne qui plonge dans
// l'eau
export const PIPES_PATH = '/models/props/pipes.glb'
const PIPE_LONG = 'modular_industrial_pipes_01_pipe02' // 1,96 m
const PIPE_RUN_Y = FLOOR_Y + 2.7
const PIPE_RUN_Z = B1.minZ + 0.22
const PIPE_RUN_START = B1.minX + 3.2
const PIPE_RUN_COUNT = 5
const PIPE_DROP_X = PIPE_RUN_START + PIPE_RUN_COUNT * 1.96 + 0.1

export function PipePiece({ position, rotation }: { position: [number, number, number]; rotation?: [number, number, number] }) {
  const { scene } = useGLTF(PIPES_PATH)
  const piece = useMemo(() => {
    const source = scene.getObjectByName(PIPE_LONG)
    const clone = source ? source.clone(true) : new THREE.Group()
    clone.position.set(0, 0, 0)
    clone.rotation.set(0, 0, 0)
    return clone
  }, [scene])
  return <primitive object={piece} position={position} rotation={rotation} />
}

function Pipes() {
  return (
    <ModelBoundary name={PIPES_PATH}>
      {Array.from({ length: PIPE_RUN_COUNT }, (_, i) => (
        <PipePiece key={i} position={[PIPE_RUN_START + 0.98 + i * 1.96, PIPE_RUN_Y, PIPE_RUN_Z]} rotation={[0, 0, Math.PI / 2]} />
      ))}
      <PipePiece position={[PIPE_DROP_X, PIPE_RUN_Y - 1.0, PIPE_RUN_Z]} />
      <PipePiece position={[PIPE_DROP_X, PIPE_RUN_Y - 2.96, PIPE_RUN_Z]} />
    </ModelBoundary>
  )
}

// Appliques grillagées (même modèle que le voyant de A3) : lueur jaune
// pâle, sans vraie lumière (le pool de lumières reste inchangé)
export const LAMP_PATH = '/models/props/caged_lamp.glb'
const LAMP_NODE = 'industrial_caged_sconce_a'
export const LAMP_SCALE = 1.4
const LAMP_Y = FLOOR_Y + 2.3
// Position (contre une face de mur) et orientation (vers la salle)
const LAMPS = [
  { x: B1.minX + 2.2, z: F.south, yaw: 0 },
  { x: F.west, z: B1.minZ + 8.6, yaw: Math.PI / 2 },
  { x: B1.minX + 11.6, z: F.north, yaw: Math.PI },
]
const LAMP_GLOW = new THREE.Color('#ffd27a')

export function WallLampModel({ flicker }: { flicker: boolean }) {
  const { scene } = useGLTF(LAMP_PATH)
  const { model, materials } = useMemo(() => {
    const source = scene.getObjectByName(LAMP_NODE)
    const model = source ? source.clone(true) : new THREE.Group()
    model.position.set(0, 0, 0)
    const materials: THREE.MeshStandardMaterial[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const clone = (mesh.material as THREE.MeshStandardMaterial).clone()
      clone.emissive = LAMP_GLOW.clone()
      clone.emissiveIntensity = 1.2
      mesh.material = clone
      materials.push(clone)
    })
    return { model, materials }
  }, [scene])
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials])
  useFrame(({ clock }) => {
    if (!flicker) return
    const t = clock.elapsedTime
    const on = Math.sin(t * 13) + Math.sin(t * 7.3) > -1.2 || Math.sin(t * 0.7) > 0.6
    materials.forEach((m) => (m.emissiveIntensity = on ? 1.2 : 0.15))
  })
  return <primitive object={model} scale={LAMP_SCALE} />
}

function WallLamps() {
  return (
    <>
      {LAMPS.map((lamp, i) => (
        <group key={i} position={[lamp.x, LAMP_Y, lamp.z]} rotation={[0, lamp.yaw, 0]}>
          <ModelBoundary name={LAMP_PATH}>
            <WallLampModel flicker={i === 1} />
          </ModelBoundary>
        </group>
      ))}
    </>
  )
}

// Gouttes qui tombent : ambiance de l'aile technique (salles B1 à B3),
// plus forte dans les salles. Un seul lecteur pour les deux salles.
const DRIP_ROOMS = [B1, getZoneBounds('minus1-b2'), getZoneBounds('minus1-b3')]

function B1Ambience() {
  useEffect(() => () => setWaterDrip(0), [])
  useFrame(() => {
    let outside = Infinity
    for (const room of DRIP_ROOMS) {
      const dx = Math.max(0, room.minX - playerPosition.x, playerPosition.x - room.maxX)
      const dz = Math.max(0, room.minZ - playerPosition.z, playerPosition.z - room.maxZ)
      outside = Math.min(outside, Math.hypot(dx, dz))
    }
    setWaterDrip(0.9 * THREE.MathUtils.clamp(1 - outside / 8, 0, 1))
  })
  return null
}

export function PoolRoomB1() {
  return (
    <>
      <PoolBasin {...B1_BASIN} />
      {B1_STAIRS.map((stairs) => (
        <TileStairs key={stairs.id} def={stairs} />
      ))}
      <RoundPillars id="minus1-b1" pillars={B1_PILLARS} height={POOL_ROOM_HEIGHT + FLOOR_Y - B1_BOTTOM_Y} baseY={B1_BOTTOM_Y} />
      <Stains />
      <VentDucts duct={B1_DUCT} />
      <Entity66View entity={b1Entity} />
      <PowerBoxes />
      <Pipes />
      <WallLamps />
      <B1Ambience />
    </>
  )
}

useGLTF.preload(PIPES_PATH)
useGLTF.preload(LAMP_PATH)
useGLTF.preload(POWER_BOX_PATH)
