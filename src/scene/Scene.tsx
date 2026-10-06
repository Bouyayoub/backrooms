import { RoomShell } from './RoomShell'
import { CeilingGrid } from './CeilingGrid'
import { FULLY_LIT_SINGLE_FLICKER } from './ceilingPresets'
import { SecretWall } from '../gameplay/SecretWall'
import { SightBaffleWalls } from '../gameplay/SightBaffleWalls'
import { TeddyBear } from '../gameplay/TeddyBear'
import { ObjectiveBoard } from '../gameplay/ObjectiveBoard'
import { TelephoneBooth } from '../gameplay/TelephoneBooth'
import { RemotePlayer } from '../network/RemotePlayer'
import { getZoneBounds } from './zoneConfig'
import { useIsZoneUnlocked } from './zoneState'
import { FOG_NEAR, FOG_FAR } from './dimensions'
import { useDebugFlag } from '../debug/debugFlags'

const SPAWN_BOUNDS = getZoneBounds('spawn')
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')

export function Scene() {
  const secondRoomUnlocked = useIsZoneUnlocked('second-room')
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
            <RoomShell minZ={SECOND_ROOM_BOUNDS.minZ} maxZ={SECOND_ROOM_BOUNDS.maxZ} capMaxZ={false} />
          )}
          <CeilingGrid
            preset={FULLY_LIT_SINGLE_FLICKER}
            depth={SECOND_ROOM_BOUNDS.maxZ - SECOND_ROOM_BOUNDS.minZ}
            centerZ={(SECOND_ROOM_BOUNDS.minZ + SECOND_ROOM_BOUNDS.maxZ) / 2}
          />
          {showSightBaffleWalls && <SightBaffleWalls />}
          {showTeddyBear && <TeddyBear />}
        </>
      )}

      <RemotePlayer />
    </>
  )
}
