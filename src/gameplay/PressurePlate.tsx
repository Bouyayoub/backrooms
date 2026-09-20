import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { playerPosition, isPlayerGrounded } from '../player/playerState'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { openDoor } from './doorState'
import { PLATE_Z, PLATE_SIZE, PLATE_HEIGHT, PLATE_TRIGGER_RADIUS } from './doorPuzzleConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2

export function PressurePlate() {
  const triggered = useRef(false)

  useFrame(() => {
    if (triggered.current || !isPlayerGrounded()) return
    const dx = playerPosition.x
    const dz = playerPosition.z - PLATE_Z
    if (Math.hypot(dx, dz) <= PLATE_TRIGGER_RADIUS) {
      triggered.current = true
      openDoor()
    }
  })

  return (
    <mesh position={[0, FLOOR_Y + PLATE_HEIGHT / 2, PLATE_Z]} receiveShadow>
      <boxGeometry args={[PLATE_SIZE, PLATE_HEIGHT, PLATE_SIZE]} />
      <meshStandardMaterial color="#8a8a8a" roughness={0.6} metalness={0.3} />
    </mesh>
  )
}
