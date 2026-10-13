import { RoomShell } from './RoomShell'
import { CeilingGrid } from './CeilingGrid'
import { CeilingLightPool } from './CeilingLightPool'
import { FULLY_LIT_SINGLE_FLICKER } from './ceilingPresets'
import { SecretWall } from '../gameplay/SecretWall'
import { SightBaffleWalls } from '../gameplay/SightBaffleWalls'
import { TeddyBear } from '../gameplay/TeddyBear'
import { DividerWall } from '../gameplay/DividerWall'
import { Door } from '../gameplay/Door'
import { PressurePlates } from '../gameplay/PressurePlate'
import { ObjectiveBoard } from '../gameplay/ObjectiveBoard'
import { TelephoneBooth } from '../gameplay/TelephoneBooth'
import { RemotePlayer } from '../network/RemotePlayer'
import { getZoneBounds } from './zoneConfig'
import { FOG_NEAR, FOG_FAR } from './dimensions'
import { useDebugFlag } from '../debug/debugFlags'

const SPAWN_BOUNDS = getZoneBounds('spawn')
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')
const THIRD_ROOM_BOUNDS = getZoneBounds('third-room')

export function Scene() {
  const showSecondRoomShell = useDebugFlag('secondRoomShell')
  const showSightBaffleWalls = useDebugFlag('sightBaffleWalls')
  const showTeddyBear = useDebugFlag('teddyBear')

  return (
    <>
      <color attach="background" args={['#050400']} />
      <fog attach="fog" args={['#050400', FOG_NEAR, FOG_FAR]} />
      <ambientLight intensity={0.19} color="#5e5028" />
      {/* Les seules vraies lumières du plafond, pour toute la carte : un
          nombre fixe, réattribuées aux dalles proches du joueur. */}
      <CeilingLightPool />

      {/* Toutes les salles sont montées dès le départ, derrière l'écran de
          chargement (voir loading/) : en monter une en pleine partie
          déclenchait un téléchargement et une recompilation des shaders de
          toute la scène (nouvelles lumières), donc un freeze. Le passage
          d'une salle à l'autre reste bloqué côté déplacement par zoneState
          (getWalkableZBounds), et par le mur secret / la porte.

          Salle de spawn */}
      <RoomShell minZ={SPAWN_BOUNDS.minZ} maxZ={SPAWN_BOUNDS.maxZ} capMinZ={false} />
      <CeilingGrid
        preset={FULLY_LIT_SINGLE_FLICKER}
        depth={SPAWN_BOUNDS.maxZ - SPAWN_BOUNDS.minZ}
        centerZ={(SPAWN_BOUNDS.minZ + SPAWN_BOUNDS.maxZ) / 2}
      />
      <ObjectiveBoard />
      <TelephoneBooth />
      <SecretWall />

      {/* Deuxième salle, derrière le mur secret */}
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
      {/* Frontière avec la troisième salle : un sas, un mur avec une porte
          au centre, ouverte seulement tant qu'une des deux plaques (une de
          chaque côté) est pressée. */}
      <DividerWall />
      <Door />
      <PressurePlates />

      {/* Troisième salle, derrière la porte (ouverte par la plaque de
          pression). Même modèle de salle carrée standard que la deuxième. */}
      <RoomShell minZ={THIRD_ROOM_BOUNDS.minZ} maxZ={THIRD_ROOM_BOUNDS.maxZ} capMaxZ={false} />
      <CeilingGrid
        preset={FULLY_LIT_SINGLE_FLICKER}
        depth={THIRD_ROOM_BOUNDS.maxZ - THIRD_ROOM_BOUNDS.minZ}
        centerZ={(THIRD_ROOM_BOUNDS.minZ + THIRD_ROOM_BOUNDS.maxZ) / 2}
      />

      <RemotePlayer />
    </>
  )
}
