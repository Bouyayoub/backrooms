import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT } from './dimensions'
import { setCollider, removeCollider } from './colliders'
import { tileTexture } from './textureUtils'
import { HUB_PILLARS, PILLAR_SIZE } from './hubConfig'

const WALL_TILE_SIZE = 2

// Une seule géométrie et un seul matériau pour tous les piliers (même
// taille, donc même répétition du papier peint des murs).
const pillarGeometry = new THREE.BoxGeometry(PILLAR_SIZE, ROOM_HEIGHT, PILLAR_SIZE)

export function HubPillars() {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')
  const material = useMemo(() => {
    const texture = tileTexture(wallColorMap, PILLAR_SIZE / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshLambertMaterial({ map: texture })
  }, [wallColorMap])

  useEffect(() => {
    HUB_PILLARS.forEach((box, i) => setCollider(`hub-pillar-${i}`, box))
    return () => HUB_PILLARS.forEach((_, i) => removeCollider(`hub-pillar-${i}`))
  }, [])

  return (
    <>
      {HUB_PILLARS.map((box, i) => (
        <mesh
          key={i}
          geometry={pillarGeometry}
          material={material}
          position={[(box.minX + box.maxX) / 2, 0, (box.minZ + box.maxZ) / 2]}
          castShadow
          receiveShadow
        />
      ))}
    </>
  )
}
