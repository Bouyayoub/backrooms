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
import { SyncButtonsPuzzle } from '../gameplay/SyncButtonsPuzzle'
import { SYNC_DOOR_Z, SYNC_DOOR_WIDTH } from '../gameplay/syncButtonsConfig'
import { RemotePlayer } from '../network/RemotePlayer'
import { HubPillars } from './HubPillars'
import { HUB_PILLARS } from './hubConfig'
import { getZoneBounds, HUB_EAST_EXIT_Z, HUB_EXIT_WIDTH } from './zoneConfig'
import type { WallOpenings } from './RoomShell'
import { FOG_NEAR, FOG_FAR } from './dimensions'
import { useDebugFlag } from '../debug/debugFlags'

const SPAWN_BOUNDS = getZoneBounds('spawn')
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')
const HUB_BOUNDS = getZoneBounds('hub')
const SYNC_ROOM_BOUNDS = getZoneBounds('sync-buttons-room')
const MIRROR_ROOM_BOUNDS = getZoneBounds('mirror-room')

// Ouvertures dans les murs de chaque salle (voir RoomShell). Constantes de
// module : RoomShell recalcule ses murs si l'objet change de référence.
// Une ouverture sur toute la largeur = frontière fournie par un autre
// composant (mur secret, mur de la porte du sas).
const CORRIDOR_FULL_WIDTH = { from: SECOND_ROOM_BOUNDS.minX, to: SECOND_ROOM_BOUNDS.maxX }
const HUB_EAST_EXIT = { from: HUB_EAST_EXIT_Z - HUB_EXIT_WIDTH / 2, to: HUB_EAST_EXIT_Z + HUB_EXIT_WIDTH / 2 }
const SYNC_DOOR_OPENING = { from: SYNC_DOOR_Z - SYNC_DOOR_WIDTH / 2, to: SYNC_DOOR_Z + SYNC_DOOR_WIDTH / 2 }

const SPAWN_OPENINGS: WallOpenings = { minZ: [CORRIDOR_FULL_WIDTH] }
const SECOND_ROOM_OPENINGS: WallOpenings = { minZ: [CORRIDOR_FULL_WIDTH], maxZ: [CORRIDOR_FULL_WIDTH] }
const HUB_OPENINGS: WallOpenings = { maxZ: [CORRIDOR_FULL_WIDTH], maxX: [HUB_EAST_EXIT] }
const SYNC_ROOM_OPENINGS: WallOpenings = { minX: [HUB_EAST_EXIT], maxX: [SYNC_DOOR_OPENING] }
const MIRROR_ROOM_OPENINGS: WallOpenings = { minX: [SYNC_DOOR_OPENING] }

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
          (isInsideUnlockedZones), et par les murs / portes.

          Salle de spawn */}
      <RoomShell id="spawn" bounds={SPAWN_BOUNDS} openings={SPAWN_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={SPAWN_BOUNDS} />
      <ObjectiveBoard />
      <TelephoneBooth />
      <SecretWall />

      {/* Deuxième salle, derrière le mur secret */}
      {showSecondRoomShell && (
        <RoomShell id="second-room" bounds={SECOND_ROOM_BOUNDS} openings={SECOND_ROOM_OPENINGS} />
      )}
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={SECOND_ROOM_BOUNDS} />
      {showSightBaffleWalls && <SightBaffleWalls />}
      {showTeddyBear && <TeddyBear />}
      {/* Frontière avec le hub : un sas, un mur avec une porte au centre,
          ouverte seulement tant qu'une des deux plaques (une de chaque
          côté) est pressée. */}
      <DividerWall />
      <Door />
      <PressurePlates />

      {/* HUB : grande salle à piliers, carrefour des branches. Sortie à
          droite (branche droite) ; la branche gauche viendra plus tard. */}
      <RoomShell id="hub" bounds={HUB_BOUNDS} openings={HUB_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={HUB_BOUNDS} blockers={HUB_PILLARS} />
      <HubPillars />

      {/* Branche droite, salle 1 : énigme 2, boutons synchronisés */}
      <RoomShell id="sync-buttons-room" bounds={SYNC_ROOM_BOUNDS} openings={SYNC_ROOM_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={SYNC_ROOM_BOUNDS} />
      <SyncButtonsPuzzle />

      {/* Branche droite, salle 2 : future énigme 7 (salles miroir), pour
          l'instant une simple salle derrière la porte des boutons. */}
      <RoomShell id="mirror-room" bounds={MIRROR_ROOM_BOUNDS} openings={MIRROR_ROOM_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MIRROR_ROOM_BOUNDS} />

      <RemotePlayer />
    </>
  )
}
