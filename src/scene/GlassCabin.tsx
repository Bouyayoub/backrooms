import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { setCollider, removeCollider } from './colliders'
import { getEnvironmentMap, nearbyLightLevel } from './skinMaterial'
import type { ZoneBounds } from './zoneConfig'

// CABINE VITRÉE (poste de commande) : montants métalliques, soubassement
// plein jusqu'à hauteur de taille, vitres au-dessus, toit vitré (la
// lumière des dalles du plafond passe). Une entrée sans porte sur le côté
// minZ (une porte animée coûtait une mise à jour par image pour rien). Les
// parois sont des colliders.

export type GlassCabinDef = {
  id: string
  bounds: ZoneBounds
  // Sol de la cabine (monde)
  floorY: number
  height: number
  // Entrée sur le côté minZ, entre ces deux x (monde)
  door: { from: number; to: number }
}

export const SMEAR_TEXTURE_PATH = '/textures/glass/smear_color.jpg'

const POST = 0.07 // section des montants
const KICK_HEIGHT = 0.95 // soubassement plein
const MAX_PANE_WIDTH = 1.3
const WALL_THICKNESS = 0.06
// Opacité de base de la vitre, et ajout là où il y a des traces
const GLASS_OPACITY = 0.1
const SMEAR_OPACITY = 1.1
const GLASS_ENV_INTENSITY = 0.6

type Box = { min: [number, number, number]; max: [number, number, number] }

function boxGeometry({ min, max }: Box) {
  const geometry = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2])
  geometry.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
  return geometry
}

// Points de séparation des vitres le long d'un côté (montants), en
// évitant de couper la porte
function splitSide(from: number, to: number) {
  const count = Math.max(1, Math.ceil((to - from) / MAX_PANE_WIDTH))
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)
}

// Côté de la cabine en segments pleins (hors porte)
type Segment = { side: 'minX' | 'maxX' | 'minZ' | 'maxZ'; from: number; to: number }
function sideSegments(def: GlassCabinDef): Segment[] {
  const b = def.bounds
  return [
    { side: 'minZ', from: b.minX, to: def.door.from },
    { side: 'minZ', from: def.door.to, to: b.maxX },
    { side: 'maxZ', from: b.minX, to: b.maxX },
    { side: 'minX', from: b.minZ, to: b.maxZ },
    { side: 'maxX', from: b.minZ, to: b.maxZ },
  ]
}

// Repère d'un segment : position le long du côté → point monde
function along(def: GlassCabinDef, side: Segment['side'], t: number) {
  const b = def.bounds
  switch (side) {
    case 'minZ':
      return { x: t, z: b.minZ }
    case 'maxZ':
      return { x: t, z: b.maxZ }
    case 'minX':
      return { x: b.minX, z: t }
    case 'maxX':
      return { x: b.maxX, z: t }
  }
}

function isAlongX(side: Segment['side']) {
  return side === 'minZ' || side === 'maxZ'
}

// Boîte fine le long d'un côté, entre deux positions et deux hauteurs
function sideBox(def: GlassCabinDef, side: Segment['side'], from: number, to: number, y0: number, y1: number, thickness: number): Box {
  const a = along(def, side, from)
  const c = along(def, side, to)
  const half = thickness / 2
  return isAlongX(side)
    ? { min: [Math.min(a.x, c.x), y0, a.z - half], max: [Math.max(a.x, c.x), y1, a.z + half] }
    : { min: [a.x - half, y0, Math.min(a.z, c.z)], max: [a.x + half, y1, Math.max(a.z, c.z)] }
}

function useGlassMaterial(at: { x: number; z: number }) {
  const gl = useThree((state) => state.gl)
  const smear = useTexture(SMEAR_TEXTURE_PATH)
  const material = useMemo(() => {
    const alphaMap = smear.clone()
    alphaMap.wrapS = alphaMap.wrapT = THREE.RepeatWrapping
    alphaMap.colorSpace = THREE.NoColorSpace
    alphaMap.needsUpdate = true
    const glass = new THREE.MeshStandardMaterial({
      color: '#d9eef0',
      roughness: 0.08,
      metalness: 0,
      transparent: true,
      opacity: GLASS_OPACITY,
      alphaMap,
      envMap: getEnvironmentMap(gl),
      envMapIntensity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    // Les traces (claires sur fond noir) s'AJOUTENT à l'opacité de base, au
    // lieu de la multiplier : la vitre reste visible partout
    glass.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphamap_fragment>',
        `diffuseColor.a = clamp( diffuseColor.a + ${SMEAR_OPACITY.toFixed(2)} * texture2D( alphaMap, vAlphaMapUv ).g, 0.0, 1.0 );`,
      )
    }
    glass.customProgramCacheKey = () => 'glass-smear-v1'
    return glass
  }, [gl, smear])

  const ref = useRef(material)
  useEffect(() => {
    ref.current = material
  }, [material])
  useFrame(() => {
    ref.current.envMapIntensity = GLASS_ENV_INTENSITY * nearbyLightLevel(at.x, at.z)
  })
  useEffect(() => () => material.dispose(), [material])
  return material
}

function useFrameMaterial(at: { x: number; z: number }) {
  const gl = useThree((state) => state.gl)
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#5d6266',
        metalness: 0.6,
        roughness: 0.45,
        envMap: getEnvironmentMap(gl),
        envMapIntensity: 0,
      }),
    [gl],
  )
  const ref = useRef(material)
  useEffect(() => {
    ref.current = material
  }, [material])
  useFrame(() => {
    ref.current.envMapIntensity = 0.5 * nearbyLightLevel(at.x, at.z)
  })
  useEffect(() => () => material.dispose(), [material])
  return material
}

// Vitre (plan) entre deux positions d'un côté
function paneGeometry(def: GlassCabinDef, side: Segment['side'], from: number, to: number, y0: number, y1: number) {
  const a = along(def, side, from)
  const c = along(def, side, to)
  const width = Math.abs(to - from)
  const geometry = new THREE.PlaneGeometry(width, y1 - y0)
  if (!isAlongX(side)) geometry.rotateY(Math.PI / 2)
  geometry.translate((a.x + c.x) / 2, (y0 + y1) / 2, (a.z + c.z) / 2)
  return geometry
}

export function GlassCabin({ def }: { def: GlassCabinDef }) {
  const { id, bounds: b, floorY, height, door } = def
  const center = useMemo(() => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }), [b])
  const glassMaterial = useGlassMaterial(center)
  const frameMaterial = useFrameMaterial(center)
  const top = floorY + height

  // Montants, traverses, soubassement et cadre du toit : un seul maillage
  const { frameGeometry, glassGeometry } = useMemo(() => {
    const frame: THREE.BufferGeometry[] = []
    const glass: THREE.BufferGeometry[] = []
    for (const segment of sideSegments(def)) {
      const { side, from, to } = segment
      const cuts = splitSide(from, to)
      for (const cut of cuts) frame.push(boxGeometry(sideBox(def, side, cut - POST / 2, cut + POST / 2, floorY, top, POST)))
      // Soubassement plein, traverse à mi-hauteur et en haut
      frame.push(boxGeometry(sideBox(def, side, from, to, floorY, floorY + KICK_HEIGHT, WALL_THICKNESS)))
      frame.push(boxGeometry(sideBox(def, side, from, to, floorY + KICK_HEIGHT - 0.02, floorY + KICK_HEIGHT + 0.05, POST)))
      frame.push(boxGeometry(sideBox(def, side, from, to, top - POST, top, POST)))
      for (let i = 0; i < cuts.length - 1; i++) glass.push(paneGeometry(def, side, cuts[i], cuts[i + 1], floorY + KICK_HEIGHT + 0.05, top - POST))
    }
    // Linteau au-dessus de l'entrée
    frame.push(boxGeometry(sideBox(def, 'minZ', door.from, door.to, top - 0.25, top, POST)))
    // Toit : poutres en travers et vitre
    const beams = splitSide(b.minX, b.maxX)
    for (const x of beams) frame.push(boxGeometry({ min: [x - POST / 2, top - POST, b.minZ], max: [x + POST / 2, top, b.maxZ] }))
    const roof = new THREE.PlaneGeometry(b.maxX - b.minX, b.maxZ - b.minZ)
    roof.rotateX(-Math.PI / 2)
    roof.translate(center.x, top - POST / 2, center.z)
    glass.push(roof)
    const frameGeometry = mergeGeometries(frame)
    const glassGeometry = mergeGeometries(glass)
    frame.forEach((g) => g.dispose())
    glass.forEach((g) => g.dispose())
    return { frameGeometry, glassGeometry }
  }, [def, b, door, floorY, top, center])
  useEffect(
    () => () => {
      frameGeometry.dispose()
      glassGeometry.dispose()
    },
    [frameGeometry, glassGeometry],
  )

  // Parois : colliders (la caméra ne passe pas au travers)
  useEffect(() => {
    const ids = sideSegments(def).map(({ side, from, to }, i) => {
      const box = sideBox(def, side, from, to, floorY, top, WALL_THICKNESS)
      const colliderId = `${id}-wall-${i}`
      setCollider(colliderId, { minX: box.min[0], maxX: box.max[0], minZ: box.min[2], maxZ: box.max[2], topY: top })
      return colliderId
    })
    return () => ids.forEach((colliderId) => removeCollider(colliderId))
  }, [def, id, floorY, top])

  return (
    <>
      <mesh geometry={frameGeometry} material={frameMaterial} />
      <mesh geometry={glassGeometry} material={glassMaterial} renderOrder={3} />
    </>
  )
}
