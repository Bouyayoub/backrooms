import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DUCT_THEME } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { projectWorldUvs } from './tiledGeometry'
import type { ZoneBounds } from './zoneConfig'
import { DUCT_BOTTOM_Y, DUCT_DEPTH, DUCT_TOP_Y, GRILLE_HEIGHT, GRILLE_WIDTH, type VentDuct } from '../gameplay/ventDuct'

// CONDUIT DE VENTILATION (salles B1, B2) : le dessin (voir gameplay/ventDuct
// pour son tracé, Entity66 pour les grilles). Faces visibles seulement (face
// avant percée aux grilles + dessous) ; le dos et le dessus touchent le mur
// et le plafond. UV projetées en mètres.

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

function buildDuctGeometry(duct: VentDuct) {
  const F = duct.faces
  const runs: DuctRun[] = [
    { along: 'x', from: F.west, to: F.east, front: F.south + DUCT_DEPTH, normal: 1 },
    { along: 'x', from: F.west, to: F.east, front: F.north - DUCT_DEPTH, normal: -1 },
    { along: 'z', from: F.south + DUCT_DEPTH, to: F.north - DUCT_DEPTH, front: F.west + DUCT_DEPTH, normal: 1 },
    { along: 'z', from: F.south + DUCT_DEPTH, to: F.north - DUCT_DEPTH, front: F.east - DUCT_DEPTH, normal: -1 },
  ]
  const parts: THREE.BufferGeometry[] = []
  const bottoms: THREE.BufferGeometry[] = []
  for (const run of runs) {
    // Face avant : rectangle (u le long du conduit, v vertical) percé aux
    // grilles de ce conduit
    const shape = new THREE.Shape()
    shape.moveTo(run.from, DUCT_BOTTOM_Y)
    shape.lineTo(run.to, DUCT_BOTTOM_Y)
    shape.lineTo(run.to, DUCT_TOP_Y)
    shape.lineTo(run.from, DUCT_TOP_Y)
    shape.closePath()
    for (const grille of duct.grilles) {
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
    face.dispose()

    // Dessous du conduit (tourné vers le bas)
    const length = run.to - run.from
    const bottom = new THREE.PlaneGeometry(run.along === 'x' ? length : DUCT_DEPTH, run.along === 'x' ? DUCT_DEPTH : length)
    bottom.rotateX(Math.PI / 2)
    const middle = (run.from + run.to) / 2
    const back = run.front - run.normal * (DUCT_DEPTH / 2)
    if (run.along === 'x') bottom.translate(middle, DUCT_BOTTOM_Y, back)
    else bottom.translate(back, DUCT_BOTTOM_Y, middle)
    bottoms.push(projectWorldUvs(bottom.toNonIndexed()))
    bottom.dispose()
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

export function VentDucts({ duct }: { duct: VentDuct }) {
  const { front, under } = useMemo(() => buildDuctGeometry(duct), [duct])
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

// Pas de dalle lumineuse du plafond au-dessus des conduits
export function ductCeilingBlockers(room: ZoneBounds, duct: VentDuct): ZoneBounds[] {
  const F = duct.faces
  return [
    { minX: room.minX, maxX: room.maxX, minZ: room.minZ, maxZ: F.south + DUCT_DEPTH + 0.1 },
    { minX: room.minX, maxX: room.maxX, minZ: F.north - DUCT_DEPTH - 0.1, maxZ: room.maxZ },
    { minX: room.minX, maxX: F.west + DUCT_DEPTH + 0.1, minZ: room.minZ, maxZ: room.maxZ },
    { minX: F.east - DUCT_DEPTH - 0.1, maxX: room.maxX, minZ: room.minZ, maxZ: room.maxZ },
  ]
}
