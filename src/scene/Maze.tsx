import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { FLOOR_Y, ROOM_HEIGHT } from './dimensions'
import { setCollider, removeCollider } from './colliders'
import { useSkinMaterial } from './skinMaterial'
import { MINUS2_THEME } from './roomThemes'
import { mazeWallBoxes, type WallBox } from '../gameplay/mazeConfig'
import { useMaze } from '../gameplay/mazeState'

// LES MURS DU LABYRINTHE DU NIVEAU -2 : tous les blocs de béton (voir
// mazeWallBoxes) réunis en UN SEUL maillage (un seul appel de dessin, quel
// que soit le nombre de murs), plus un collider par bloc (déplacements et
// caméra). Reconstruit si le labyrinthe change (graine reçue de l'hôte) :
// même matériau, donc aucune recompilation de shader.
//
// Les coordonnées de texture sont en mètres (u le long du mur, v en
// hauteur) : le béton garde la même taille sur tous les murs, longs ou
// courts, et se raccorde d'un bloc à l'autre. Faces créées : les 4 faces
// verticales et le dessus (le dessous touche le sol).

const HEIGHT = ROOM_HEIGHT

function buildWallGeometry(boxes: WallBox[]) {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const y0 = FLOOR_Y
  const y1 = FLOOR_Y + HEIGHT

  // Une face verticale de (ax, az) à (bx, bz), vue depuis le côté de sa
  // normale (nx, nz) ; u0 : coordonnée de texture au point a
  const face = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, u0: number, u1: number) => {
    const base = positions.length / 3
    positions.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az)
    for (let i = 0; i < 4; i++) normals.push(nx, 0, nz)
    uvs.push(u0, y0, u1, y0, u1, y1, u0, y1)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  for (const b of boxes) {
    // Chaque face est décrite de gauche à droite vue de l'extérieur, pour
    // que ses triangles soient tournés vers sa normale
    face(b.minX, b.maxZ, b.maxX, b.maxZ, 0, 1, b.minX, b.maxX) // Nord (+Z)
    face(b.maxX, b.minZ, b.minX, b.minZ, 0, -1, -b.maxX, -b.minX) // Sud (-Z)
    face(b.maxX, b.maxZ, b.maxX, b.minZ, 1, 0, -b.maxZ, -b.minZ) // Est (+X)
    face(b.minX, b.minZ, b.minX, b.maxZ, -1, 0, b.minZ, b.maxZ) // Ouest (-X)
    // Dessus (caché par le plafond, mais le bloc reste plein vu de haut)
    const base = positions.length / 3
    positions.push(b.minX, y1, b.minZ, b.minX, y1, b.maxZ, b.maxX, y1, b.maxZ, b.maxX, y1, b.minZ)
    for (let i = 0; i < 4; i++) normals.push(0, 1, 0)
    uvs.push(b.minX, b.minZ, b.minX, b.maxZ, b.maxX, b.maxZ, b.maxX, b.minZ)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

export function Maze() {
  const maze = useMaze()
  const boxes = useMemo(() => mazeWallBoxes(maze), [maze])
  const geometry = useMemo(() => buildWallGeometry(boxes), [boxes])
  useEffect(() => () => geometry.dispose(), [geometry])
  // Coordonnées de texture en mètres : une répétition par tileSize mètres
  const material = useSkinMaterial(MINUS2_THEME.wall, 1, 1)

  useEffect(() => {
    const ids = boxes.map((box, i) => {
      const id = `maze-wall-${i}`
      setCollider(id, box)
      return id
    })
    return () => ids.forEach(removeCollider)
  }, [boxes])

  return <mesh geometry={geometry} material={material} receiveShadow />
}
