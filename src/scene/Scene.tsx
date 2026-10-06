import { RoomShell } from './RoomShell'
import { CeilingGrid } from './CeilingGrid'
import { FULLY_LIT_SINGLE_FLICKER } from './ceilingPresets'
import { SecretWall } from '../gameplay/SecretWall'
import { SightBaffleWalls } from '../gameplay/SightBaffleWalls'
import { TeddyBear } from '../gameplay/TeddyBear'
import { DividerWall } from '../gameplay/DividerWall'
import { Door } from '../gameplay/Door'
import { PressurePlate } from '../gameplay/PressurePlate'
import { ObjectiveBoard } from '../gameplay/ObjectiveBoard'
import { TelephoneBooth } from '../gameplay/TelephoneBooth'
import { RemotePlayer } from '../network/RemotePlayer'
import { getZoneBounds } from './zoneConfig'
import { useIsZoneUnlocked } from './zoneState'
import { FOG_NEAR, FOG_FAR } from './dimensions'
import { useDebugFlag } from '../debug/debugFlags'

const SPAWN_BOUNDS = getZoneBounds('spawn')
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')
const THIRD_ROOM_BOUNDS = getZoneBounds('third-room')

export function Scene() {
  const secondRoomUnlocked = useIsZoneUnlocked('second-room')
  const thirdRoomUnlocked = useIsZoneUnlocked('third-room')
  const showSecondRoomShell = useDebugFlag('secondRoomShell')
  const showSightBaffleWalls = useDebugFlag('sightBaffleWalls')
  const showTeddyBear = useDebugFlag('teddyBear')

  return (
    <>
      <color attach="background" args={['#050400']} />
      <fog attach="fog" args={['#050400', FOG_NEAR, FOG_FAR]} />
      <ambientLight intensity={0.19} color="#5e5028" />

      {/* Salle de spawn : toujours chargée */}
      <RoomShell minZ={SPAWN_BOUNDS.minZ} maxZ={SPAWN_BOUNDS.maxZ} capMinZ={false} />
      <CeilingGrid
        preset={FULLY_LIT_SINGLE_FLICKER}
        depth={SPAWN_BOUNDS.maxZ - SPAWN_BOUNDS.minZ}
        centerZ={(SPAWN_BOUNDS.minZ + SPAWN_BOUNDS.maxZ) / 2}
      />
      <ObjectiveBoard />
      <TelephoneBooth />
      <SecretWall />

      {/* Deuxième salle : montée seulement une fois le mur secret franchi.
          Dimensionnée à la profondeur du brouillard (voir zoneConfig), donc
          volontairement petite plutôt qu'un grand couloir à charger d'un coup. */}
      {secondRoomUnlocked && (
        <>
          {showSecondRoomShell && (
            <RoomShell
              minZ={SECOND_ROOM_BOUNDS.minZ}
              maxZ={SECOND_ROOM_BOUNDS.maxZ}
              capMaxZ={false}
              capMinZ={false}
            />
          )}
          <CeilingGrid
            preset={FULLY_LIT_SINGLE_FLICKER}
            depth={SECOND_ROOM_BOUNDS.maxZ - SECOND_ROOM_BOUNDS.minZ}
            centerZ={(SECOND_ROOM_BOUNDS.minZ + SECOND_ROOM_BOUNDS.maxZ) / 2}
          />
          {showSightBaffleWalls && <SightBaffleWalls />}
          {showTeddyBear && <TeddyBear />}
          {/* Frontière avec la troisième salle : un mur avec une porte au
              centre, bloquée tant que la plaque de pression n'a pas été
              actionnée. */}
          <DividerWall />
          <Door />
          <PressurePlate />
        </>
      )}

      {/* Troisième salle : montée seulement une fois la porte franchie
          (donc après avoir trouvé et actionné la plaque de pression). Même
          modèle de salle carrée standard que la deuxième. */}
      {thirdRoomUnlocked && (
        <>
          <RoomShell minZ={THIRD_ROOM_BOUNDS.minZ} maxZ={THIRD_ROOM_BOUNDS.maxZ} capMaxZ={false} />
          <CeilingGrid
            preset={FULLY_LIT_SINGLE_FLICKER}
            depth={THIRD_ROOM_BOUNDS.maxZ - THIRD_ROOM_BOUNDS.minZ}
            centerZ={(THIRD_ROOM_BOUNDS.minZ + THIRD_ROOM_BOUNDS.maxZ) / 2}
          />
        </>
      )}

      <RemotePlayer />
    </>
  )
}
