import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_WIDTH, ROOM_HEIGHT } from '../scene/dimensions'
import {
  setCollider,
  removeCollider,
  setAirborneCollider,
  removeAirborneCollider,
} from '../scene/colliders'
import {
  SECRET_WALL_Z,
  SECRET_WALL_THICKNESS,
  SECRET_DOOR_WIDTH,
  SECRET_DOOR_HEIGHT,
  BLUE_TAPE_WIDTH,
  BLUE_TAPE_COLOR,
} from './secretWallConfig'

const WALL_TILE_SIZE = 2

// Rebords latéraux, hauts et bas du mur (non visibles ou cachés dans les dalles/murs extérieurs)
const edgeMaterial = new THREE.MeshStandardMaterial({ color: '#7a6b45', roughness: 0.9 })

// Matériau du scotch bleu de masquage
const tapeMaterial = new THREE.MeshStandardMaterial({
  color: BLUE_TAPE_COLOR,
  roughness: 0.6,
  metalness: 0.1,
})

function makeWallMaterial(source: THREE.Texture, width: number, height: number) {
  const texture = source.clone()
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(width / WALL_TILE_SIZE, height / WALL_TILE_SIZE)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 })
}

// Cadre rectangulaire en scotch bleu délimitant la porte
function BlueTapeOutline() {
  const floorY = -ROOM_HEIGHT / 2
  const doorCenterY = floorY + SECRET_DOOR_HEIGHT / 2
  const halfDoor = SECRET_DOOR_WIDTH / 2
  const tapeTopY = floorY + SECRET_DOOR_HEIGHT

  return (
    <group>
      {/* Montant vertical gauche */}
      <mesh
        material={tapeMaterial}
        position={[-halfDoor, doorCenterY, 0]}
      >
        <planeGeometry args={[BLUE_TAPE_WIDTH, SECRET_DOOR_HEIGHT]} />
      </mesh>

      {/* Montant vertical droit */}
      <mesh
        material={tapeMaterial}
        position={[halfDoor, doorCenterY, 0]}
      >
        <planeGeometry args={[BLUE_TAPE_WIDTH, SECRET_DOOR_HEIGHT]} />
      </mesh>

      {/* Barre horizontale supérieure (linteau) */}
      <mesh
        material={tapeMaterial}
        position={[0, tapeTopY, 0]}
      >
        <planeGeometry args={[SECRET_DOOR_WIDTH + BLUE_TAPE_WIDTH, BLUE_TAPE_WIDTH]} />
      </mesh>
    </group>
  )
}

export function SecretWall() {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')

  const frontBackMaterial = useMemo(
    () => makeWallMaterial(wallColorMap, ROOM_WIDTH, ROOM_HEIGHT),
    [wallColorMap],
  )

  // Ordre des matériaux de BoxGeometry : +x, -x, +y, -y, +z, -z
  const wallMaterials = useMemo(
    () => [
      edgeMaterial,
      edgeMaterial,
      edgeMaterial,
      edgeMaterial,
      frontBackMaterial,
      frontBackMaterial,
    ],
    [frontBackMaterial],
  )

  useEffect(() => {
    const halfRoom = ROOM_WIDTH / 2
    const halfDoor = SECRET_DOOR_WIDTH / 2
    const minZ = SECRET_WALL_Z - SECRET_WALL_THICKNESS / 2
    const maxZ = SECRET_WALL_Z + SECRET_WALL_THICKNESS / 2
    const floorY = -ROOM_HEIGHT / 2
    const lintelBottomY = floorY + SECRET_DOOR_HEIGHT

    // Panneau solide gauche (bloque le joueur)
    setCollider('secret-wall-left', {
      minX: -halfRoom,
      maxX: -halfDoor,
      minZ,
      maxZ,
    })

    // Panneau solide droit (bloque le joueur)
    setCollider('secret-wall-right', {
      minX: halfDoor,
      maxX: halfRoom,
      minZ,
      maxZ,
    })

    // Linteau au-dessus du passage (bloque seulement si le joueur saute dans le haut du mur)
    setAirborneCollider('secret-wall-lintel', {
      minX: -halfDoor,
      maxX: halfDoor,
      minZ,
      maxZ,
      minY: lintelBottomY,
    })

    return () => {
      removeCollider('secret-wall-left')
      removeCollider('secret-wall-right')
      removeAirborneCollider('secret-wall-lintel')
    }
  }, [])

  const tapeOffsetZ = SECRET_WALL_THICKNESS / 2 + 0.002

  return (
    <group position={[0, 0, SECRET_WALL_Z]}>
      {/* Mur plein et opaque */}
      <mesh material={wallMaterials} receiveShadow>
        <boxGeometry args={[ROOM_WIDTH, ROOM_HEIGHT, SECRET_WALL_THICKNESS]} />
      </mesh>

      {/* Cadre de scotch bleu côté salle de spawn (+Z) */}
      <group position={[0, 0, tapeOffsetZ]}>
        <BlueTapeOutline />
      </group>

      {/* Cadre de scotch bleu côté deuxième salle (-Z) pour repérer la sortie */}
      <group position={[0, 0, -tapeOffsetZ]} rotation={[0, Math.PI, 0]}>
        <BlueTapeOutline />
      </group>
    </group>
  )
}
