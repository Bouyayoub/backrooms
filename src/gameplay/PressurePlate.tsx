import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { playerPosition, isPlayerGrounded } from '../player/playerState'
import { getRemoteState } from '../network/remotePlayerState'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { openDoor } from './doorState'
import { PLATE_X, PLATE_Z, PLATE_SIZE, PLATE_HEIGHT, PLATE_TRIGGER_RADIUS } from './doorPuzzleConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2

function isNearPlate(x: number, z: number) {
  const dx = x - PLATE_X
  const dz = z - PLATE_Z
  return Math.hypot(dx, dz) <= PLATE_TRIGGER_RADIUS
}

export function PressurePlate() {
  const triggered = useRef(false)

  useFrame(() => {
    if (triggered.current) return

    if (isPlayerGrounded() && isNearPlate(playerPosition.x, playerPosition.z)) {
      triggered.current = true
      openDoor()
      return
    }

    // L'autre joueur peut aussi la déclencher — on ne connaît pas son état
    // "au sol" (non envoyé sur le réseau), simple approximation par la
    // position pour ce cas coopératif.
    const remote = getRemoteState()
    if (remote && isNearPlate(remote.x, remote.z)) {
      triggered.current = true
      openDoor()
    }
  })

  return (
    <mesh position={[PLATE_X, FLOOR_Y + PLATE_HEIGHT / 2, PLATE_Z]} receiveShadow>
      <boxGeometry args={[PLATE_SIZE, PLATE_HEIGHT, PLATE_SIZE]} />
      <meshStandardMaterial color="#8a8a8a" roughness={0.6} metalness={0.3} />
    </mesh>
  )
}
