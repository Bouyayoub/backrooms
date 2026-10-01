import { useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_WIDTH, ROOM_HEIGHT } from './dimensions'
import { tileTexture } from './textureUtils'

const WALL_TILE_SIZE = 2 // taille (en unités) d'une répétition du papier peint
const FLOOR_TILE_SIZE = 1.5 // idem pour la moquette

// Sert de fond visible au plafond (recouvert par le plan texturé de
// CeilingGrid, voir ce fichier — cette face n'est donc normalement jamais vue)
const ceilingGroutMaterial = new THREE.MeshStandardMaterial({
  color: new THREE.Color('#93863f').multiplyScalar(0.5),
  side: THREE.BackSide,
  roughness: 0.95,
})

// Face désactivée : utilisée à la frontière entre deux zones, là où un autre
// composant (ex: SecretWall) fournit déjà le mur — évite un doublon qui
// bloquerait le passage ou créerait un z-fighting avec ce mur.
const hiddenMaterial = new THREE.MeshStandardMaterial({ visible: false })

type RoomShellProps = {
  minZ: number
  maxZ: number
  // Bouchent (ou non) les faces de bout, côté maxZ et minZ respectivement.
  capMaxZ?: boolean
  capMinZ?: boolean
}

// Une zone = une boîte scellée (murs/sol/plafond) de cette forme, comme
// l'était l'unique Room d'origine, mais dimensionnée pour une seule salle à
// la fois plutôt que toute la carte — pour pouvoir la monter/démonter zone
// par zone (voir zoneState).
export function RoomShell({ minZ, maxZ, capMaxZ = true, capMinZ = true }: RoomShellProps) {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')
  const floorColorMap = useTexture('/textures/floor/carpet_color.jpg')

  const depth = maxZ - minZ
  const centerZ = (minZ + maxZ) / 2

  // Les murs latéraux (les plus longs, les plus vus) et les murs de bout du
  // couloir n'ont pas les mêmes proportions réelles — chacun a besoin de sa
  // propre répétition de texture pour ne pas paraître écrasé/étiré.
  const sideWallMaterial = useMemo(() => {
    const texture = tileTexture(wallColorMap, depth / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshStandardMaterial({ map: texture, side: THREE.BackSide, roughness: 0.9 })
  }, [wallColorMap, depth])

  const endWallMaterial = useMemo(() => {
    const texture = tileTexture(wallColorMap, ROOM_WIDTH / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshStandardMaterial({ map: texture, side: THREE.BackSide, roughness: 0.9 })
  }, [wallColorMap])

  const floorMaterial = useMemo(() => {
    const texture = tileTexture(floorColorMap, ROOM_WIDTH / FLOOR_TILE_SIZE, depth / FLOOR_TILE_SIZE)
    return new THREE.MeshStandardMaterial({ map: texture, side: THREE.BackSide, roughness: 1 })
  }, [floorColorMap, depth])

  // Ordre attendu par BoxGeometry pour un tableau de matériaux : +x, -x, +y, -y, +z, -z
  // (la face +z est du côté maxZ, la face -z du côté minZ)
  const materials = useMemo(
    () => [
      sideWallMaterial,
      sideWallMaterial,
      ceilingGroutMaterial,
      floorMaterial,
      capMaxZ ? endWallMaterial : hiddenMaterial,
      capMinZ ? endWallMaterial : hiddenMaterial,
    ],
    [sideWallMaterial, endWallMaterial, floorMaterial, capMaxZ, capMinZ],
  )

  return (
    <mesh receiveShadow material={materials} position={[0, 0, centerZ]}>
      <boxGeometry args={[ROOM_WIDTH, ROOM_HEIGHT, depth]} />
    </mesh>
  )
}
