import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { tileTexture } from '../scene/textureUtils'
import { setOverheadCollider, removeOverheadCollider } from '../scene/colliders'

const WALL_TILE_SIZE = 2
// Dessous du linteau : même couleur unie que les rebords du mur du sas
// (DividerWall) ; les deux faces vues depuis les salles portent le papier peint.
const edgeMaterial = new THREE.MeshLambertMaterial({ color: '#7a6b45' })

type WallLintelProps = {
  id: string
  // Centre de l'ouverture, sur la frontière entre les deux salles. Par
  // défaut, le mur est perpendiculaire à l'axe X (mur "est/ouest", plan
  // x = constante) ; `alongX` : mur perpendiculaire à Z (plan z = constante,
  // l'ouverture s'étend en X).
  x: number
  z: number
  width: number
  // Hauteur (monde) du bas du linteau : le haut de l'ouverture.
  bottomY: number
  alongX?: boolean
}

// Le morceau de mur épais au-dessus d'une ouverture (porte, conduit) qui
// n'occupe pas toute la hauteur de la salle. Obstacle en hauteur : on passe
// dessous si la tête ne dépasse pas bottomY.
export function WallLintel({ id, x, z, width, bottomY, alongX = false }: WallLintelProps) {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')
  // Dépasse très légèrement du plafond pour ne pas lui être coplanaire.
  const topY = ROOM_HEIGHT / 2 + 0.05
  const height = topY - bottomY

  // Ordre des faces de BoxGeometry : +x, -x, +y, -y, +z, -z. Les deux
  // faces vues depuis les salles portent le papier peint.
  const materials = useMemo(() => {
    const texture = tileTexture(wallColorMap, width / WALL_TILE_SIZE, height / WALL_TILE_SIZE)
    const front = new THREE.MeshLambertMaterial({ map: texture })
    return alongX
      ? [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, front, front]
      : [front, front, edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial]
  }, [wallColorMap, width, height, alongX])

  const sizeX = alongX ? width : WALL_THICKNESS
  const sizeZ = alongX ? WALL_THICKNESS : width

  useEffect(() => {
    setOverheadCollider(id, {
      minX: x - sizeX / 2,
      maxX: x + sizeX / 2,
      minZ: z - sizeZ / 2,
      maxZ: z + sizeZ / 2,
      minY: bottomY,
    })
    return () => removeOverheadCollider(id)
  }, [id, x, z, sizeX, sizeZ, bottomY])

  return (
    <mesh position={[x, bottomY + height / 2, z]} material={materials} receiveShadow>
      <boxGeometry args={[sizeX, height, sizeZ]} />
    </mesh>
  )
}
