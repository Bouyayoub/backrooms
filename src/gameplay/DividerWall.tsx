import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_WIDTH, ROOM_HEIGHT } from '../scene/dimensions'
import { setCollider, removeCollider, setAirborneCollider, removeAirborneCollider } from '../scene/colliders'
import { WALL_Z, WALL_THICKNESS, DOOR_WIDTH, DOOR_HEIGHT } from './doorPuzzleConfig'

const WALL_TILE_SIZE = 2

// Les petites faces latérales/hautes/basses des segments (les "rebords" de
// l'ouverture) sont trop étroites pour la même répétition de texture que la
// grande face visible — le motif y paraît écrasé. Une couleur unie évite le
// problème plutôt que de calculer une répétition dédiée pour des surfaces
// à peine visibles.
const edgeMaterial = new THREE.MeshStandardMaterial({ color: '#7a6b45', roughness: 0.9 })

function makeWallMaterial(source: THREE.Texture, width: number, height: number) {
  const texture = source.clone()
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(width / WALL_TILE_SIZE, height / WALL_TILE_SIZE)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 })
}

export function DividerWall() {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')

  const halfRoom = ROOM_WIDTH / 2
  const halfDoor = DOOR_WIDTH / 2
  const sideWidth = halfRoom - halfDoor
  const sideCenterX = halfDoor + sideWidth / 2

  // Le linteau dépasse très légèrement au-dessus du plafond (epsilon) pour
  // ne pas être exactement coplanaire avec la face plafond de Room — sans
  // ça, les deux surfaces se disputeraient le rendu au même endroit
  // (scintillement dit "z-fighting").
  const lintelTopY = ROOM_HEIGHT / 2 + 0.05
  const lintelBottomY = -ROOM_HEIGHT / 2 + DOOR_HEIGHT
  const lintelHeight = lintelTopY - lintelBottomY
  const lintelCenterY = (lintelTopY + lintelBottomY) / 2

  const sideFrontMaterial = useMemo(
    () => makeWallMaterial(wallColorMap, sideWidth, ROOM_HEIGHT),
    [wallColorMap, sideWidth],
  )
  const lintelFrontMaterial = useMemo(
    () => makeWallMaterial(wallColorMap, DOOR_WIDTH, lintelHeight),
    [wallColorMap, lintelHeight],
  )

  // Ordre attendu par BoxGeometry pour un tableau de matériaux : +x, -x, +y, -y, +z, -z
  const sideMaterials = useMemo(
    () => [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, sideFrontMaterial, sideFrontMaterial],
    [sideFrontMaterial],
  )
  const lintelMaterials = useMemo(
    () => [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, lintelFrontMaterial, lintelFrontMaterial],
    [lintelFrontMaterial],
  )

  useEffect(() => {
    const minZ = WALL_Z - WALL_THICKNESS / 2
    const maxZ = WALL_Z + WALL_THICKNESS / 2
    setCollider('divider-wall-left', { minX: -halfRoom, maxX: -halfDoor, minZ, maxZ })
    setCollider('divider-wall-right', { minX: halfDoor, maxX: halfRoom, minZ, maxZ })
    // Le linteau est permanent (contrairement à la porte) : au sol, on passe
    // librement dessous ; en l'air (saut), il bloque comme un mur plein.
    setAirborneCollider('divider-wall-lintel', {
      minX: -halfDoor,
      maxX: halfDoor,
      minZ,
      maxZ,
      minY: lintelBottomY,
    })
    return () => {
      removeCollider('divider-wall-left')
      removeCollider('divider-wall-right')
      removeAirborneCollider('divider-wall-lintel')
    }
  }, [halfRoom, halfDoor, lintelBottomY])

  return (
    <group position={[0, 0, WALL_Z]}>
      <mesh position={[-sideCenterX, 0, 0]} material={sideMaterials} receiveShadow>
        <boxGeometry args={[sideWidth, ROOM_HEIGHT, WALL_THICKNESS]} />
      </mesh>
      <mesh position={[sideCenterX, 0, 0]} material={sideMaterials} receiveShadow>
        <boxGeometry args={[sideWidth, ROOM_HEIGHT, WALL_THICKNESS]} />
      </mesh>
      <mesh position={[0, lintelCenterY, 0]} material={lintelMaterials} receiveShadow>
        <boxGeometry args={[DOOR_WIDTH, lintelHeight, WALL_THICKNESS]} />
      </mesh>
    </group>
  )
}
