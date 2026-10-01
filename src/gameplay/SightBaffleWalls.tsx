import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_WIDTH, ROOM_HEIGHT } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { tileTexture } from '../scene/textureUtils'
import { BAFFLE_WALL_THICKNESS, BAFFLE_WALL_Z, BAFFLE_GAP_WIDTH } from './sightBaffleConfig'

const WALL_TILE_SIZE = 2
const edgeMaterial = new THREE.MeshStandardMaterial({ color: '#7a6b45', roughness: 0.9 })

const MURET_LENGTH = (ROOM_WIDTH - BAFFLE_GAP_WIDTH) / 2

type Side = 'left' | 'right'

// Un muret part du mur latéral et avance vers le centre de la salle, sans
// aller jusqu'au bout : il s'arrête à BAFFLE_GAP_WIDTH/2 du centre, laissant
// un passage direct (plus de zigzag) tout en bouchant la vue sur son coin.
function Muret({ side, wallColorMap }: { side: Side; wallColorMap: THREE.Texture }) {
  const outerX = side === 'left' ? -ROOM_WIDTH / 2 : ROOM_WIDTH / 2
  const centerX = side === 'left' ? outerX + MURET_LENGTH / 2 : outerX - MURET_LENGTH / 2
  const minX = side === 'left' ? outerX : outerX - MURET_LENGTH
  const maxX = side === 'left' ? outerX + MURET_LENGTH : outerX

  const frontMaterial = useMemo(() => {
    const texture = tileTexture(wallColorMap, MURET_LENGTH / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 })
  }, [wallColorMap])

  // Ordre attendu par BoxGeometry pour un tableau de matériaux : +x, -x, +y, -y, +z, -z
  const materials = useMemo(
    () => [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, frontMaterial, frontMaterial],
    [frontMaterial],
  )

  useEffect(() => {
    const id = `muret-${side}`
    setCollider(id, {
      minX,
      maxX,
      minZ: BAFFLE_WALL_Z - BAFFLE_WALL_THICKNESS / 2,
      maxZ: BAFFLE_WALL_Z + BAFFLE_WALL_THICKNESS / 2,
    })
    return () => removeCollider(id)
  }, [side, minX, maxX])

  return (
    <mesh position={[centerX, 0, BAFFLE_WALL_Z]} material={materials} receiveShadow>
      <boxGeometry args={[MURET_LENGTH, ROOM_HEIGHT, BAFFLE_WALL_THICKNESS]} />
    </mesh>
  )
}

// Deux murets au milieu de la salle, un par mur latéral, leurs bordures
// intérieures face à face de part et d'autre d'un passage central : on
// traverse tout droit, mais la vue sur les deux coins du fond reste bouchée
// depuis l'entrée.
export function SightBaffleWalls() {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')

  return (
    <>
      <Muret side="left" wallColorMap={wallColorMap} />
      <Muret side="right" wallColorMap={wallColorMap} />
    </>
  )
}
