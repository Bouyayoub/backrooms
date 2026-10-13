import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { WallLintel } from './WallLintel'

const FLOOR_Y = -ROOM_HEIGHT / 2
const DOOR_THICKNESS = 0.08
const SLIDE_SPEED = 2.5

const doorMaterial = new THREE.MeshStandardMaterial({ color: '#5c5f63', roughness: 0.5, metalness: 0.6 })

type SinkingDoorProps = {
  id: string
  // Centre de la porte, sur la frontière entre les deux salles (mur
  // perpendiculaire à l'axe X, comme WallLintel).
  x: number
  z: number
  width: number
  height: number
  open: boolean
}

// Porte métallique qui, une fois ouverte, s'enfonce dans le sol (en
// dessous, il n'y a rien à voir, la caméra n'y va jamais) et ne remonte
// plus. Le linteau au-dessus fait partie de la porte.
export function SinkingDoor({ id, x, z, width, height, open }: SinkingDoorProps) {
  const doorRef = useRef<THREE.Mesh>(null)
  const closedY = FLOOR_Y + height / 2
  const openY = FLOOR_Y - height / 2 - 0.05

  useEffect(() => {
    if (open) return
    setCollider(id, {
      minX: x - DOOR_THICKNESS / 2,
      maxX: x + DOOR_THICKNESS / 2,
      minZ: z - width / 2,
      maxZ: z + width / 2,
    })
    return () => removeCollider(id)
  }, [id, x, z, width, open])

  useFrame((_, delta) => {
    const door = doorRef.current
    if (!door || !open) return
    door.position.y = THREE.MathUtils.damp(door.position.y, openY, SLIDE_SPEED, delta)
  })

  return (
    <>
      <WallLintel id={`${id}-lintel`} x={x} z={z} width={width} bottomY={FLOOR_Y + height} />
      <mesh ref={doorRef} position={[x, closedY, z]} material={doorMaterial} receiveShadow>
        <boxGeometry args={[DOOR_THICKNESS, height, width]} />
      </mesh>
    </>
  )
}
