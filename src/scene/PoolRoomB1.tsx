import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLOOR_Y, POOL_ROOM_HEIGHT } from './dimensions'
import { PoolBasin } from './PoolBasin'
import { TileStairs } from './TileStairs'
import { RoundPillars } from './RoundPillars'
import { POOL_PILLAR_RADIUS, MINUS1_SIDE_ARCH } from './poolConfig'
import { DUCT_THEME } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { projectWorldUvs } from './tiledGeometry'
import { setCollider, removeCollider } from './colliders'
import { fitModel } from './fitModel'
import { getEnvironmentMap } from './skinMaterial'
import { ModelBoundary } from './ModelBoundary'
import {
  B1,
  B1_BASIN,
  B1_BOTTOM_Y,
  B1_EXIT_ARCH,
  B1_GRILLES,
  B1_PILLARS,
  B1_STAIRS,
  B1_WALL_FACES,
  B1_WATER_Y,
  DUCT_BOTTOM_Y,
  DUCT_DEPTH,
  DUCT_TOP_Y,
  GRILLE_HEIGHT,
  GRILLE_WIDTH,
} from '../gameplay/b1Config'
import { Entity66 } from '../gameplay/Entity66'
import { setWaterDrip } from '../audio/soundManager'
import { playerPosition } from '../player/playerState'

// SALLE B1 du niveau -1 : la salle des piliers inondée (voir b1Config pour
// le plan). Ce fichier dessine le décor ; l'Entité 66 et ses grilles sont
// dans gameplay/Entity66.

// --- Conduit de ventilation ---------------------------------------------------------
// Faces visibles seulement (face avant percée aux grilles + dessous) ; le
// dos et le dessus touchent le mur et le plafond. UV projetées en mètres.

type DuctRun = {
  // Axe de la face avant, et ses bornes le long de cet axe
  along: 'x' | 'z'
  from: number
  to: number
  // Position de la face avant (z pour un conduit le long de X, x sinon) et
  // sens vers la salle
  front: number
  normal: 1 | -1
}

const F = B1_WALL_FACES
const DUCT_RUNS: DuctRun[] = [
  { along: 'x', from: F.west, to: F.east, front: F.south + DUCT_DEPTH, normal: 1 },
  { along: 'x', from: F.west, to: F.east, front: F.north - DUCT_DEPTH, normal: -1 },
  { along: 'z', from: F.south + DUCT_DEPTH, to: F.north - DUCT_DEPTH, front: F.west + DUCT_DEPTH, normal: 1 },
  { along: 'z', from: F.south + DUCT_DEPTH, to: F.north - DUCT_DEPTH, front: F.east - DUCT_DEPTH, normal: -1 },
]

function buildDuctGeometry() {
  const parts: THREE.BufferGeometry[] = []
  const bottoms: THREE.BufferGeometry[] = []
  for (const run of DUCT_RUNS) {
    // Face avant : rectangle (u le long du conduit, v vertical) percé aux
    // grilles de ce conduit
    const shape = new THREE.Shape()
    shape.moveTo(run.from, DUCT_BOTTOM_Y)
    shape.lineTo(run.to, DUCT_BOTTOM_Y)
    shape.lineTo(run.to, DUCT_TOP_Y)
    shape.lineTo(run.from, DUCT_TOP_Y)
    shape.closePath()
    for (const grille of B1_GRILLES) {
      if (grille.along !== run.along) continue
      const onFront = run.along === 'x' ? Math.abs(grille.z - run.front) < 0.01 : Math.abs(grille.x - run.front) < 0.01
      if (!onFront) continue
      const u = run.along === 'x' ? grille.x : grille.z
      const hole = new THREE.Path()
      hole.moveTo(u - GRILLE_WIDTH / 2, grille.y - GRILLE_HEIGHT / 2)
      hole.lineTo(u - GRILLE_WIDTH / 2, grille.y + GRILLE_HEIGHT / 2)
      hole.lineTo(u + GRILLE_WIDTH / 2, grille.y + GRILLE_HEIGHT / 2)
      hole.lineTo(u + GRILLE_WIDTH / 2, grille.y - GRILLE_HEIGHT / 2)
      hole.closePath()
      shape.holes.push(hole)
    }
    // La forme est dans le plan XY (normale +Z) : on la tourne vers la salle
    const face = new THREE.ShapeGeometry(shape)
    const position = face.attributes.position
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i)
      const v = position.getY(i)
      if (run.along === 'x') position.setXYZ(i, u, v, run.front)
      else position.setXYZ(i, run.front, v, u)
    }
    // Normales vers la salle (et ordre des sommets à l'endroit)
    const flip = run.along === 'x' ? run.normal < 0 : run.normal > 0
    if (flip) {
      const index = face.getIndex()
      if (index) {
        for (let i = 0; i < index.count; i += 3) {
          const a = index.getX(i + 1)
          index.setX(i + 1, index.getX(i + 2))
          index.setX(i + 2, a)
        }
      }
    }
    face.computeVertexNormals()
    parts.push(projectWorldUvs(face.toNonIndexed()))

    // Dessous du conduit (tourné vers le bas)
    const length = run.to - run.from
    const bottom = new THREE.PlaneGeometry(run.along === 'x' ? length : DUCT_DEPTH, run.along === 'x' ? DUCT_DEPTH : length)
    bottom.rotateX(Math.PI / 2)
    const middle = (run.from + run.to) / 2
    const back = run.front - run.normal * (DUCT_DEPTH / 2)
    if (run.along === 'x') bottom.translate(middle, DUCT_BOTTOM_Y, back)
    else bottom.translate(back, DUCT_BOTTOM_Y, middle)
    bottoms.push(projectWorldUvs(bottom.toNonIndexed()))
  }
  const front = mergeGeometries(parts)
  const under = mergeGeometries(bottoms)
  ;[...parts, ...bottoms].forEach((part) => part.dispose())
  return { front, under }
}

// Le dessous du conduit regarde le sol : les lumières, au plafond, ne
// l'éclairent jamais. Une faible lueur propre (sa propre texture) évite un
// aplat noir.
const DUCT_UNDERSIDE_GLOW = new THREE.Color('#5a5850')

function Ducts() {
  const { front, under } = useMemo(() => buildDuctGeometry(), [])
  useEffect(
    () => () => {
      front.dispose()
      under.dispose()
    },
    [front, under],
  )
  // UV en mètres (voir tiledGeometry)
  const material = useSkinMaterial(DUCT_THEME.wall, 1, 1)
  const underMaterial = useMemo(() => {
    const clone = material.clone() as THREE.MeshLambertMaterial
    clone.emissive = DUCT_UNDERSIDE_GLOW
    clone.emissiveMap = clone.map
    return clone
  }, [material])
  useEffect(() => () => underMaterial.dispose(), [underMaterial])
  return (
    <>
      <mesh geometry={front} material={material} />
      <mesh geometry={under} material={underMaterial} />
    </>
  )
}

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
const POWER_BOX_PATH = '/models/props/power_box.glb'
const POWER_BOX_HEIGHT = 0.75
const POWER_BOX_DEPTH = 0.17
const POWER_BOX_Y = FLOOR_Y + 1.05
// Tôle peinte gris clair : sans reflets d'environnement elle paraît noire,
// mais avec trop de reflets elle ressort presque blanche, comme éclairée à
// part, dans cette salle sombre. Reflets faibles et peinture ternie.
const POWER_BOX_ENV_INTENSITY = 0.55
const POWER_BOX_TINT = new THREE.Color('#b9b4a6')

function PowerBoxModel() {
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
const PIPES_PATH = '/models/props/pipes.glb'
const PIPE_LONG = 'modular_industrial_pipes_01_pipe02' // 1,96 m
const PIPE_RUN_Y = FLOOR_Y + 2.7
const PIPE_RUN_Z = B1.minZ + 0.22
const PIPE_RUN_START = B1.minX + 3.2
const PIPE_RUN_COUNT = 5
const PIPE_DROP_X = PIPE_RUN_START + PIPE_RUN_COUNT * 1.96 + 0.1

function PipePiece({ position, rotation }: { position: [number, number, number]; rotation?: [number, number, number] }) {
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
const LAMP_PATH = '/models/props/caged_lamp.glb'
const LAMP_NODE = 'industrial_caged_sconce_a'
const LAMP_SCALE = 1.4
const LAMP_Y = FLOOR_Y + 2.3
// Position (contre une face de mur) et orientation (vers la salle)
const LAMPS = [
  { x: B1.minX + 2.2, z: F.south, yaw: 0 },
  { x: F.west, z: B1.minZ + 8.6, yaw: Math.PI / 2 },
  { x: B1.minX + 11.6, z: F.north, yaw: Math.PI },
]
const LAMP_GLOW = new THREE.Color('#ffd27a')

function WallLampModel({ flicker }: { flicker: boolean }) {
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

// Gouttes qui tombent : ambiance, plus forte dans la salle
function B1Ambience() {
  const center = useRef({ x: (B1.minX + B1.maxX) / 2, z: (B1.minZ + B1.maxZ) / 2 })
  useEffect(() => () => setWaterDrip(0), [])
  useFrame(() => {
    const { x, z } = center.current
    const dx = Math.max(0, Math.abs(playerPosition.x - x) - (B1.maxX - B1.minX) / 2)
    const dz = Math.max(0, Math.abs(playerPosition.z - z) - (B1.maxZ - B1.minZ) / 2)
    const outside = Math.hypot(dx, dz)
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
      <Ducts />
      <Entity66 />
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
