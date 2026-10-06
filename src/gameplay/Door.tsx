import { useEffect, useMemo, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { isDoorOpen, subscribeDoor } from './doorState'
import { DOOR_Z, DOOR_WIDTH, DOOR_HEIGHT, DOOR_THICKNESS } from './doorPuzzleConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2
const COLLIDER_ID = 'door'

// Tranche du battant (les petits côtés, à peine visibles) : une couleur
// unie plutôt que d'étirer l'image de porte dessus, même logique que les
// rebords du mur (DividerWall).
const edgeMaterial = new THREE.MeshStandardMaterial({ color: '#2e2620', roughness: 0.8 })

export function Door() {
  // useSyncExternalStore : le hook React officiel pour qu'un composant se
  // re-render quand un état extérieur à React (ici doorState.ts) change.
  const open = useSyncExternalStore(subscribeDoor, isDoorOpen)
  const doorColorMap = useTexture('/textures/door/door_color.jpg')

  const frontMaterial = useMemo(() => {
    const texture = doorColorMap.clone()
    texture.colorSpace = THREE.SRGBColorSpace
    texture.needsUpdate = true
    return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 })
  }, [doorColorMap])

  // Ordre attendu par BoxGeometry pour un tableau de matériaux : +x, -x, +y, -y, +z, -z
  const materials = useMemo(
    () => [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, frontMaterial, frontMaterial],
    [frontMaterial],
  )

  useEffect(() => {
    if (open) {
      removeCollider(COLLIDER_ID)
      return
    }
    setCollider(COLLIDER_ID, {
      minX: -DOOR_WIDTH / 2,
      maxX: DOOR_WIDTH / 2,
      minZ: DOOR_Z - DOOR_THICKNESS / 2,
      maxZ: DOOR_Z + DOOR_THICKNESS / 2,
    })
    return () => removeCollider(COLLIDER_ID)
  }, [open])

  if (open) return null

  return (
    <mesh position={[0, FLOOR_Y + DOOR_HEIGHT / 2, DOOR_Z]} material={materials} receiveShadow>
      <boxGeometry args={[DOOR_WIDTH, DOOR_HEIGHT, DOOR_THICKNESS]} />
    </mesh>
  )
}
