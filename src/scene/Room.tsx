import { useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_WIDTH, ROOM_HEIGHT, ROOM_DEPTH } from './dimensions'
import { tileTexture } from './textureUtils'

const WALL_TILE_SIZE = 2 // taille (en unités) d'une répétition du papier peint
const FLOOR_TILE_SIZE = 1.5 // idem pour la moquette

// Sert de fond visible dans les interstices entre les dalles de CeilingGrid
const ceilingGroutMaterial = new THREE.MeshStandardMaterial({
  color: new THREE.Color('#93863f').multiplyScalar(0.5),
  side: THREE.BackSide,
  roughness: 0.95,
})

export function Room() {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')
  const floorColorMap = useTexture('/textures/floor/carpet_color.jpg')

  // Les murs latéraux (les plus longs, les plus vus) et les murs de bout du
  // couloir n'ont pas les mêmes proportions réelles — chacun a besoin de sa
  // propre répétition de texture pour ne pas paraître écrasé/étiré.
  const sideWallMaterial = useMemo(() => {
    const texture = tileTexture(wallColorMap, ROOM_DEPTH / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshStandardMaterial({ map: texture, side: THREE.BackSide, roughness: 0.9 })
  }, [wallColorMap])

  const endWallMaterial = useMemo(() => {
    const texture = tileTexture(wallColorMap, ROOM_WIDTH / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshStandardMaterial({ map: texture, side: THREE.BackSide, roughness: 0.9 })
  }, [wallColorMap])

  const floorMaterial = useMemo(() => {
    const texture = tileTexture(floorColorMap, ROOM_WIDTH / FLOOR_TILE_SIZE, ROOM_DEPTH / FLOOR_TILE_SIZE)
    return new THREE.MeshStandardMaterial({ map: texture, side: THREE.BackSide, roughness: 1 })
  }, [floorColorMap])

  // Ordre attendu par BoxGeometry pour un tableau de matériaux : +x, -x, +y, -y, +z, -z
  const materials = useMemo(
    () => [
      sideWallMaterial,
      sideWallMaterial,
      ceilingGroutMaterial,
      floorMaterial,
      endWallMaterial,
      endWallMaterial,
    ],
    [sideWallMaterial, endWallMaterial, floorMaterial],
  )

  return (
    <mesh receiveShadow material={materials}>
      <boxGeometry args={[ROOM_WIDTH, ROOM_HEIGHT, ROOM_DEPTH]} />
    </mesh>
  )
}
