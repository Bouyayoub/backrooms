import { useEffect, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import { registerInteractable } from '../interaction/interactionState'
import { playerPosition, requestTeleport } from '../player/playerState'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'
import { playElevatorDing, playKeypadError, setElevatorRide } from '../audio/soundManager'
import { IndustrialButton } from './IndustrialButton'
import {
  getCabinFloor,
  isElevatorMoving,
  isElevatorRiding,
  isElevatorUnlocked,
  requestElevatorTravel,
  subscribeElevator,
  updateElevator,
  type Floor,
} from './elevatorState'
import { ELEVATOR_DOOR_Z, FLOOR_Y, floorOffset } from './elevatorConfig'

// Énigme 10 : l'intérieur des deux cabines (niveau 0 et sa jumelle du
// niveau -1) et le déroulé d'un trajet. Logique d'état dans elevatorState.
//
// Le trajet est simulé : tout le jeu est construit à une seule hauteur. À
// l'arrivée, les joueurs à bord sont téléportés dans la cabine de l'autre
// niveau, identique et à la même position relative : portes fermées, on ne
// voit pas la différence.

// Au-delà, l'autre joueur est considéré comme déconnecté
const REMOTE_TIMEOUT_MS = 2000

const CABIN_BOUNDS: Record<Floor, ZoneBounds> = {
  0: getZoneBounds('elevator-cabin'),
  [-1]: getZoneBounds('minus1-cabin'),
}

function isInside(bounds: ZoneBounds, x: number, z: number) {
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ
}

function isLocalInCabin(floor: Floor) {
  return isInside(CABIN_BOUNDS[floor], playerPosition.x, playerPosition.z)
}

// Personne d'autre connecté : on peut partir seul. Sinon, l'autre joueur
// doit être à bord (personne ne reste isolé à un niveau).
function isTeammateAboard(floor: Floor) {
  const remote = getRemoteState()
  if (!remote || getRemoteStateAge() > REMOTE_TIMEOUT_MS) return true
  return isInside(CABIN_BOUNDS[floor], remote.x, remote.z)
}

// --- Bouton de la cabine ------------------------------------------------------------
// Sur le mur latéral est (+X, simple plan), près de la porte, tourné vers
// l'intérieur (-X)

const BUTTON_Y = FLOOR_Y + 1.2
const BUTTON_OFFSET_FROM_DOOR = 0.5
const BUTTON_INTERACT_DISTANCE = 1.3

function CabinButton({ floor }: { floor: Floor }) {
  const bounds = CABIN_BOUNDS[floor]
  const x = bounds.maxX
  const z = ELEVATOR_DOOR_Z + floorOffset(floor).z - BUTTON_OFFSET_FROM_DOOR
  // Utilisable quand la cabine est arrêtée à ce niveau
  const ready = useSyncExternalStore(
    subscribeElevator,
    () => isElevatorUnlocked() && !isElevatorMoving() && getCabinFloor() === floor,
  )
  const target: Floor = floor === 0 ? -1 : 0

  useEffect(() => {
    if (!ready) return
    return registerInteractable({
      id: `elevator-cabin-button-${floor}`,
      x: x - 0.1,
      z,
      maxDistance: BUTTON_INTERACT_DISTANCE,
      // Refusé (buzzer) si l'autre joueur, connecté, n'est pas à bord
      label: 'Fermer les portes',
      onInteract: () => {
        if (!isTeammateAboard(floor)) {
          playKeypadError()
          return
        }
        requestElevatorTravel(target)
      },
    })
  }, [ready, floor, x, z, target])

  // Rotation : le bouton (+Y du modèle) regarde vers -X (voir
  // IndustrialButton) ; allumé pendant le trajet
  return <IndustrialButton position={[x, BUTTON_Y, z]} rotation={[0, 0, Math.PI / 2]} isHeld={isElevatorMoving} />
}

// --- Déroulé d'un trajet, chaque frame ---------------------------------------------------

function ElevatorLogic() {
  useFrame(() => {
    const from = updateElevator(performance.now() / 1000)
    if (from !== null) {
      const to = getCabinFloor()
      // Passage dans la cabine de l'autre niveau, même position relative
      if (isLocalInCabin(from)) {
        const start = floorOffset(from)
        const end = floorOffset(to)
        requestTeleport(playerPosition.x + end.x - start.x, playerPosition.z + end.z - start.z)
        playElevatorDing()
      }
    }
    // Moteur pendant le trajet, pour ceux qui sont à bord
    setElevatorRide(isElevatorRiding() && isLocalInCabin(getCabinFloor()))
  })
  return null
}

export function ElevatorCabins() {
  return (
    <>
      <ElevatorLogic />
      <CabinButton floor={0} />
      <CabinButton floor={-1} />
    </>
  )
}
