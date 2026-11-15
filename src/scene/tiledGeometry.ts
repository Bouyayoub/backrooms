import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Géométries carrelées (marches, paliers...) : plusieurs blocs fusionnés en
// UN seul objet (un seul appel de dessin), avec des coordonnées de texture
// "projetées" depuis le monde, en mètres. Chaque face prend les deux axes
// monde de son plan (dessus : x et z ; face avant : x et y ; côté : z et y) :
// les joints du carrelage tombent aux mêmes endroits d'un bloc à l'autre,
// sans carreau étiré ni coupé à la jonction. À utiliser avec un matériau
// répété "par mètre" : useSkinMaterial(skin, 1, 1).

export type TiledBox = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }

// Remplace les UV d'une géométrie (déjà placée dans le monde) par la
// projection de chaque sommet sur le plan de sa face
export function projectWorldUvs(geometry: THREE.BufferGeometry) {
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const uv = geometry.attributes.uv
  for (let i = 0; i < position.count; i++) {
    const nx = Math.abs(normal.getX(i))
    const ny = Math.abs(normal.getY(i))
    const nz = Math.abs(normal.getZ(i))
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    if (ny >= nx && ny >= nz) uv.setXY(i, x, -z)
    else if (nx >= nz) uv.setXY(i, z, y)
    else uv.setXY(i, x, y)
  }
  uv.needsUpdate = true
  return geometry
}

export function buildTiledBoxes(boxes: TiledBox[]) {
  const parts = boxes.map((b) => {
    const box = new THREE.BoxGeometry(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ)
    box.translate((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2)
    return projectWorldUvs(box)
  })
  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return merged
}
