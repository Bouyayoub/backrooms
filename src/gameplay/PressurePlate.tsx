import { useFrame } from '@react-three/fiber'
import { playerPosition, isPlayerGrounded } from '../player/playerState'
import { getRemoteState } from '../network/remotePlayerState'
import { registerRoomDebug } from '../debug/debugKeys'
import { getGhostPlate, isPlateHeld, setGhostPlate, setPlateHeld } from './doorState'
import { DOOR_PLATES, PLATE_TRIGGER_RADIUS, type DoorPlateId } from './doorPuzzleConfig'
import { PressurePlateModel } from './PressurePlateModel'

function isNear(plate: { x: number; z: number }, x: number, z: number) {
  return Math.hypot(x - plate.x, z - plate.z) <= PLATE_TRIGGER_RADIUS
}

function PressurePlate({ id, x, z }: { id: DoorPlateId; x: number; z: number }) {
  // Réévaluée à chaque frame (et plus déclenchée une seule fois) : la plaque
  // n'est pressée que tant que quelqu'un se tient dessus.
  useFrame(() => {
    const plate = { x, z }
    const localOnPlate = isPlayerGrounded() && isNear(plate, playerPosition.x, playerPosition.z)
    // On ne connaît pas l'état "au sol" de l'autre joueur (non envoyé sur
    // le réseau) : simple approximation par sa position.
    const remote = getRemoteState()
    const remoteOnPlate = remote !== null && isNear(plate, remote.x, remote.z)
    setPlateHeld(id, localOnPlate || remoteOnPlate || getGhostPlate() === id)
  })

  return <PressurePlateModel x={x} z={z} isPressed={() => isPlateHeld(id)} />
}

// Les deux plaques du sas, de part et d'autre de la porte.
export function PressurePlates() {
  return (
    <>
      {DOOR_PLATES.map((plate) => (
        <PressurePlate key={plate.id} id={plate.id} x={plate.x} z={plate.z} />
      ))}
    </>
  )
}

// Debug énigme 1 : simule l'autre joueur debout sur la plaque la plus
// éloignée de soi. En solo : se mettre sur une plaque, appuyer sur la touche de debug A,
// traverser la porte ; réappuyer pour retirer le fantôme.
registerRoomDebug(['second-room', 'hub'], 'A', 'Sas (énigme 1) : fantôme sur la plaque opposée (on/off)', () => {
  const current = getGhostPlate()
  if (current) {
    setGhostPlate(null)
    console.log(`[debug] fantôme retiré de la plaque "${current}"`)
    return
  }
  const distance = (plate: { x: number; z: number }) =>
    Math.hypot(plate.x - playerPosition.x, plate.z - playerPosition.z)
  const farthest = DOOR_PLATES.reduce((a, b) => (distance(b) > distance(a) ? b : a))
  setGhostPlate(farthest.id)
  console.log(`[debug] fantôme posé sur la plaque "${farthest.id}"`)
})
