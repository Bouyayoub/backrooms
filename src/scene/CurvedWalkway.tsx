import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { setGroundSurface, removeGroundSurface } from './ground'
import { POOL_THEME, type SurfaceSkin } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'

// PASSERELLE COURBE (poolrooms) : un chemin carrelé qui serpente au milieu
// d'un bassin, au niveau du sol, avec ses flancs qui descendent jusqu'au
// fond. La courbe passe par des points de contrôle (courbe de Catmull-Rom,
// arrondie entre eux) ; elle est découpée en petits tronçons droits.
//
// Pour les déplacements, c'est une surface "chemin" (voir ground) : le
// joueur tient dessus tant qu'il est à moins d'une demi-largeur de la ligne,
// et tombe dans l'eau au-delà.

export type CurvedWalkwayDef = {
  id: string
  // Points de contrôle (au sol)
  controlPoints: { x: number; z: number }[]
  width: number
  // Dessus (le sol des salles) et bas des flancs (fond du bassin)
  topY: number
  bottomY: number
}

// Nombre de tronçons droits par mètre de courbe
const SEGMENTS_PER_METER = 3

type Sample = { x: number; z: number; nx: number; nz: number; distance: number }

// Points régulièrement espacés le long de la courbe, avec la normale (vers
// la gauche du sens de marche) et la distance parcourue depuis le début
export function sampleWalkway(def: CurvedWalkwayDef): Sample[] {
  const curve = new THREE.CatmullRomCurve3(def.controlPoints.map((p) => new THREE.Vector3(p.x, 0, p.z)))
  const count = Math.max(2, Math.ceil(curve.getLength() * SEGMENTS_PER_METER))
  const points = curve.getSpacedPoints(count)
  let distance = 0
  return points.map((point, i) => {
    if (i > 0) distance += point.distanceTo(points[i - 1])
    const tangent = curve.getTangentAt(i / count)
    return { x: point.x, z: point.z, nx: tangent.z, nz: -tangent.x, distance }
  })
}

// Dessus + deux flancs, en une géométrie. UV en mètres : le dessus projeté
// depuis le monde (x, z), les flancs déroulés (distance le long, hauteur)
function buildWalkwayGeometry(def: CurvedWalkwayDef, samples: Sample[]) {
  const half = def.width / 2
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const quadStrip = (
    vertex: (s: Sample, side: 0 | 1) => [number, number, number],
    normal: (s: Sample) => [number, number, number],
    uv: (s: Sample, side: 0 | 1) => [number, number],
    flip: boolean,
  ) => {
    const base = positions.length / 3
    samples.forEach((s) => {
      for (const side of [0, 1] as const) {
        positions.push(...vertex(s, side))
        normals.push(...normal(s))
        uvs.push(...uv(s, side))
      }
    })
    for (let i = 0; i < samples.length - 1; i++) {
      const a = base + i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      if (flip) indices.push(a, c, b, b, c, d)
      else indices.push(a, b, c, b, d, c)
    }
  }

  // Dessus : bord gauche (side 0) et bord droit (side 1)
  quadStrip(
    (s, side) => {
      const k = side === 0 ? half : -half
      return [s.x + s.nx * k, def.topY, s.z + s.nz * k]
    },
    () => [0, 1, 0],
    (s, side) => {
      const k = side === 0 ? half : -half
      return [s.x + s.nx * k, -(s.z + s.nz * k)]
    },
    false,
  )
  // Flancs gauche et droit : du dessus (side 0) au fond (side 1)
  for (const sign of [1, -1] as const) {
    quadStrip(
      (s, side) => [s.x + s.nx * half * sign, side === 0 ? def.topY : def.bottomY, s.z + s.nz * half * sign],
      (s) => [s.nx * sign, 0, s.nz * sign],
      (s, side) => [s.distance * sign, side === 0 ? def.topY : def.bottomY],
      sign === 1,
    )
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

export function CurvedWalkway({ def, skin = POOL_THEME.floor }: { def: CurvedWalkwayDef; skin?: SurfaceSkin }) {
  const samples = useMemo(() => sampleWalkway(def), [def])
  const geometry = useMemo(() => buildWalkwayGeometry(def, samples), [def, samples])
  useEffect(() => () => geometry.dispose(), [geometry])

  const center = useMemo(() => {
    const middle = samples[Math.floor(samples.length / 2)]
    return { x: middle.x, z: middle.z }
  }, [samples])
  const material = useSkinMaterial(skin, 1, 1, center)

  useEffect(() => {
    const half = def.width / 2
    const points = samples.map((s) => ({ x: s.x, z: s.z }))
    const bounds = {
      minX: Math.min(...points.map((p) => p.x)) - half,
      maxX: Math.max(...points.map((p) => p.x)) + half,
      minZ: Math.min(...points.map((p) => p.z)) - half,
      maxZ: Math.max(...points.map((p) => p.z)) + half,
    }
    setGroundSurface(def.id, { bounds, y: def.topY, path: { points, halfWidth: half } })
    return () => removeGroundSurface(def.id)
  }, [def, samples])

  return <mesh geometry={geometry} material={material} receiveShadow />
}
