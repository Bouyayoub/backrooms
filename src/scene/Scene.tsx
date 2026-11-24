import { RoomShell } from './RoomShell'
import { CeilingGrid } from './CeilingGrid'
import { CeilingLightPool } from './CeilingLightPool'
import { FULLY_LIT_SINGLE_FLICKER, DIM_WITH_OUTAGES } from './ceilingPresets'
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
import { VentPuzzle } from '../gameplay/VentPuzzle'
import { NeonCorridor } from '../gameplay/NeonCorridor'
import { MirrorPuzzle } from '../gameplay/MirrorPuzzle'
import { LightsOutPuzzle } from '../gameplay/LightsOutPuzzle'
import { CircuitPuzzle } from '../gameplay/CircuitPuzzle'
import { ElevatorDoor } from '../gameplay/ElevatorDoor'
import { ElevatorCabins } from '../gameplay/ElevatorCabin'
import { choiceRoomPower, memoryRoomPower } from '../gameplay/mirrorState'
import { JumpscareMonster } from '../death/JumpscareMonster'
import { DeathDirector } from '../death/DeathDirector'
import { RemotePlayer } from '../network/RemotePlayer'
import { HubPillars } from './HubPillars'
import { DUCT_THEME, ELEVATOR_THEME, MINUS2_THEME, POOL_THEME } from './roomThemes'
import { Minus1Whiteboard } from './Minus1Whiteboard'
import { Minus2Hub } from './Minus2Hub'
import { CORRIDOR_OPENING, STAIRWELL_OPENING } from '../gameplay/minus2Config'
import { FlashlightRig } from '../flashlight/FlashlightRig'
import { DarkEntity } from '../gameplay/DarkEntity'
import { Maze } from './Maze'
import { MazePipes } from './MazePipes'
import { MazeSteam } from './MazeSteam'
import { MazeBatteries } from './MazeBatteries'
import { TeddyDecoy } from '../gameplay/TeddyDecoy'
import { Level0Objects } from '../gameplay/Level0Objects'
import { FloorAmbientLight } from './FloorAmbientLight'
import { PoolBasin } from './PoolBasin'
import {
  MINUS1_FINAL_ARCH,
  MINUS1_HUB_BASINS,
  MINUS1_HUB_FLOOR_HOLES,
  MINUS1_HUB_PILLARS,
  MINUS1_SIDE_ARCH,
} from './poolConfig'
import { RoundPillars, pillarBlockers } from './RoundPillars'
import { PoolRoomA1, A1_FLOOR_HOLES } from './PoolRoomA1'
import { PoolRoomA2 } from './PoolRoomA2'
import { PoolRoomA3 } from './PoolRoomA3'
import { A2_ENTRY_ARCH, A2_EXIT_ARCH } from '../gameplay/a2Config'
import { PoolRoomB1 } from './PoolRoomB1'
import { PoolRoomB2 } from './PoolRoomB2'
import { PoolRoomB3 } from './PoolRoomB3'
import { PoolRoomF } from './PoolRoomF'
import { F_DUCT } from '../gameplay/fConfig'
import { B3_DUCT, B3_LAYOUTS, B3_PILLARS } from '../gameplay/b3Config'
import { B2_BASIN, B2_DUCT, B2_ENTRY_ARCH, B2_EXIT_ARCH } from '../gameplay/b2Config'
import { WaterRipples } from './WaterRipples'
import { WaterShadows } from '../gameplay/WaterShadow'
import { B1_FLOOR_HOLES, B1_EXIT_ARCH, B1_PILLARS, B1_DUCT } from '../gameplay/b1Config'
import { ductCeilingBlockers } from './VentDucts'
import { AnimationTestRoom } from '../debug/AnimationTestRoom'
import { HUB_PILLARS } from './hubConfig'
import {
  getZoneBounds,
  HUB_EAST_EXIT_Z,
  HUB_WEST_EXIT_Z,
  HUB_EXIT_WIDTH,
  VENT_DOOR_Z,
  VENT_DOOR_WIDTH,
  DUCT_Z,
  DUCT_WIDTH,
  NEON_CORRIDOR_Z,
  NEON_CORRIDOR_WIDTH,
  MIRROR_CENTER_X,
  MIRROR_MEMORY_OPENING_WIDTH,
  MIRROR_DOOR_Z,
  ELEVATOR_X,
  ELEVATOR_DOOR_WIDTH,
  MINUS1_OFFSET,
} from './zoneConfig'
import type { WallOpenings } from './RoomShell'
import { FOG_NEAR, FOG_FAR, POOL_ROOM_HEIGHT } from './dimensions'
import { useDebugFlag } from '../debug/debugFlags'

const SPAWN_BOUNDS = getZoneBounds('spawn')
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')
const HUB_BOUNDS = getZoneBounds('hub')
const SYNC_ROOM_BOUNDS = getZoneBounds('sync-buttons-room')
const MIRROR_ROOM_BOUNDS = getZoneBounds('mirror-room')
const MIRROR_MEMORY_A_BOUNDS = getZoneBounds('mirror-memory-a')
const MIRROR_MEMORY_B_BOUNDS = getZoneBounds('mirror-memory-b')
const CODE_B_ROOM_BOUNDS = getZoneBounds('code-b-room')
const VENT_ROOM_BOUNDS = getZoneBounds('vent-room')
const VENT_DUCT_BOUNDS = getZoneBounds('vent-duct')
const VENT_DOOR_CORRIDOR_BOUNDS = getZoneBounds('vent-door-corridor')
const VENT_EXIT_ROOM_BOUNDS = getZoneBounds('vent-exit-room')
const NEON_CORRIDOR_BOUNDS = getZoneBounds('neon-corridor')
const NEON_END_ROOM_BOUNDS = getZoneBounds('neon-end-room')
const ELEVATOR_CABIN_BOUNDS = getZoneBounds('elevator-cabin')
const MINUS1_CABIN_BOUNDS = getZoneBounds('minus1-cabin')
const MINUS1_HUB_BOUNDS = getZoneBounds('minus1-hub')
const MINUS1_A1_BOUNDS = getZoneBounds('minus1-a1')
const MINUS1_A2_BOUNDS = getZoneBounds('minus1-a2')
const MINUS1_A3_BOUNDS = getZoneBounds('minus1-a3')
const MINUS1_B1_BOUNDS = getZoneBounds('minus1-b1')
const MINUS1_B2_BOUNDS = getZoneBounds('minus1-b2')
const MINUS1_B3_BOUNDS = getZoneBounds('minus1-b3')
const MINUS1_B2_BLOCKERS = ductCeilingBlockers(MINUS1_B2_BOUNDS, B2_DUCT)
// B3 : ni au-dessus des conduits, des piliers, ni là où peut être accroché
// le laser (toutes les dispositions)
const MINUS1_B3_BLOCKERS = [
  ...pillarBlockers(B3_PILLARS),
  ...ductCeilingBlockers(MINUS1_B3_BOUNDS, B3_DUCT),
  ...B3_LAYOUTS.map(({ source }) => ({ minX: source.x - 0.6, maxX: source.x + 0.6, minZ: source.z - 0.9, maxZ: source.z + 0.5 })),
]
// B1 : pas de dalle lumineuse au-dessus des piliers ni des conduits
const MINUS1_B1_BLOCKERS = [...pillarBlockers(B1_PILLARS), ...ductCeilingBlockers(MINUS1_B1_BOUNDS, B1_DUCT)]
// Toute la salle A2 est percée (cuve, balcon et quai en blocs), A3 aussi
// (mezzanine et contrebas)
const MINUS1_A2_FLOOR_HOLES = [MINUS1_A2_BOUNDS]
const MINUS1_A3_FLOOR_HOLES = [MINUS1_A3_BOUNDS]
const MINUS1_FINAL_BOUNDS = getZoneBounds('minus1-final')
const MINUS2_HUB_BOUNDS = getZoneBounds('minus2-hub')
const MINUS2_CORRIDOR_BOUNDS = getZoneBounds('minus2-corridor')
const MINUS2_MAZE_BOUNDS = getZoneBounds('minus2-maze')
// Pas de dalle lumineuse au-dessus d'un pilier
const MINUS1_HUB_BLOCKERS = pillarBlockers(MINUS1_HUB_PILLARS)

// Ouvertures dans les murs de chaque salle (voir RoomShell). Constantes de
// module : RoomShell recalcule ses murs si l'objet change de référence.
// Une ouverture sur toute la largeur = frontière fournie par un autre
// composant (mur secret, mur de la porte du sas).
const CORRIDOR_FULL_WIDTH = { from: SECOND_ROOM_BOUNDS.minX, to: SECOND_ROOM_BOUNDS.maxX }
const HUB_EAST_EXIT = { from: HUB_EAST_EXIT_Z - HUB_EXIT_WIDTH / 2, to: HUB_EAST_EXIT_Z + HUB_EXIT_WIDTH / 2 }
const SYNC_DOOR_OPENING = { from: SYNC_DOOR_Z - SYNC_DOOR_WIDTH / 2, to: SYNC_DOOR_Z + SYNC_DOOR_WIDTH / 2 }
const HUB_WEST_EXIT = { from: HUB_WEST_EXIT_Z - HUB_EXIT_WIDTH / 2, to: HUB_WEST_EXIT_Z + HUB_EXIT_WIDTH / 2 }
const VENT_DOOR_OPENING = { from: VENT_DOOR_Z - VENT_DOOR_WIDTH / 2, to: VENT_DOOR_Z + VENT_DOOR_WIDTH / 2 }
const DUCT_OPENING = { from: DUCT_Z - DUCT_WIDTH / 2, to: DUCT_Z + DUCT_WIDTH / 2 }
// Toute la largeur d'un passage étroit (couloir, conduit) : ses deux bouts
// sont ouverts, les murs des salles A et B les encadrent.
const DUCT_ENDS = { from: VENT_DUCT_BOUNDS.minZ, to: VENT_DUCT_BOUNDS.maxZ }
const VENT_CORRIDOR_ENDS = { from: VENT_DOOR_CORRIDOR_BOUNDS.minZ, to: VENT_DOOR_CORRIDOR_BOUNDS.maxZ }

const SPAWN_OPENINGS: WallOpenings = { minZ: [CORRIDOR_FULL_WIDTH] }
const SECOND_ROOM_OPENINGS: WallOpenings = { minZ: [CORRIDOR_FULL_WIDTH], maxZ: [CORRIDOR_FULL_WIDTH] }
// Porte de l'ascenseur, au fond du hub
const ELEVATOR_OPENING = { from: ELEVATOR_X - ELEVATOR_DOOR_WIDTH / 2, to: ELEVATOR_X + ELEVATOR_DOOR_WIDTH / 2 }
const HUB_OPENINGS: WallOpenings = {
  maxZ: [CORRIDOR_FULL_WIDTH],
  minZ: [ELEVATOR_OPENING],
  maxX: [HUB_EAST_EXIT],
  minX: [HUB_WEST_EXIT],
}
const SYNC_ROOM_OPENINGS: WallOpenings = { minX: [HUB_EAST_EXIT], maxX: [SYNC_DOOR_OPENING] }
const MIRROR_MEMORY_OPENING = {
  from: MIRROR_CENTER_X - MIRROR_MEMORY_OPENING_WIDTH / 2,
  to: MIRROR_CENTER_X + MIRROR_MEMORY_OPENING_WIDTH / 2,
}
// Même largeur que les autres portes (SinkingDoor de 1,2 m)
const MIRROR_DOOR_OPENING = { from: MIRROR_DOOR_Z - 0.6, to: MIRROR_DOOR_Z + 0.6 }
const MIRROR_ROOM_OPENINGS: WallOpenings = {
  minX: [SYNC_DOOR_OPENING],
  maxX: [MIRROR_DOOR_OPENING],
  minZ: [MIRROR_MEMORY_OPENING],
  maxZ: [MIRROR_MEMORY_OPENING],
}
const MIRROR_MEMORY_A_OPENINGS: WallOpenings = { minZ: [MIRROR_MEMORY_OPENING] }
const MIRROR_MEMORY_B_OPENINGS: WallOpenings = { maxZ: [MIRROR_MEMORY_OPENING] }
const CODE_B_ROOM_OPENINGS: WallOpenings = { minX: [MIRROR_DOOR_OPENING] }
const ELEVATOR_CABIN_OPENINGS: WallOpenings = { maxZ: [ELEVATOR_OPENING] }
// Niveau -1 : même porte, décalée avec tout le niveau (voir MINUS1_OFFSET)
const MINUS1_ELEVATOR_OPENING = { from: ELEVATOR_OPENING.from + MINUS1_OFFSET.x, to: ELEVATOR_OPENING.to + MINUS1_OFFSET.x }
const MINUS1_CABIN_OPENINGS: WallOpenings = { maxZ: [MINUS1_ELEVATOR_OPENING] }
const MINUS1_HUB_OPENINGS: WallOpenings = {
  minZ: [MINUS1_ELEVATOR_OPENING],
  maxX: [MINUS1_SIDE_ARCH],
  minX: [MINUS1_SIDE_ARCH],
  maxZ: [MINUS1_FINAL_ARCH],
}
const MINUS1_A1_OPENINGS: WallOpenings = { minX: [MINUS1_SIDE_ARCH], maxX: [A2_ENTRY_ARCH] }
const MINUS1_A2_OPENINGS: WallOpenings = { minX: [A2_ENTRY_ARCH], maxX: [A2_EXIT_ARCH] }
const MINUS1_A3_OPENINGS: WallOpenings = { minX: [A2_EXIT_ARCH] }
const MINUS1_B1_OPENINGS: WallOpenings = { maxX: [MINUS1_SIDE_ARCH], minX: [B1_EXIT_ARCH] }
const MINUS1_B2_OPENINGS: WallOpenings = { maxX: [B2_ENTRY_ARCH], minX: [B2_EXIT_ARCH] }
const MINUS1_B3_OPENINGS: WallOpenings = { maxX: [B2_EXIT_ARCH] }
const MINUS1_FINAL_OPENINGS: WallOpenings = { minZ: [MINUS1_FINAL_ARCH] }
// Toute la salle est percée : quais, îlot et fond sont des blocs (PoolRoomF)
const MINUS1_FINAL_FLOOR_HOLES = [MINUS1_FINAL_BOUNDS]
const MINUS1_FINAL_BLOCKERS = ductCeilingBlockers(MINUS1_FINAL_BOUNDS, F_DUCT)
const VENT_ROOM_OPENINGS: WallOpenings = { maxX: [HUB_WEST_EXIT], minX: [VENT_DOOR_OPENING, DUCT_OPENING] }
const VENT_DUCT_OPENINGS: WallOpenings = { minX: [DUCT_ENDS], maxX: [DUCT_ENDS] }
const VENT_CORRIDOR_OPENINGS: WallOpenings = { minX: [VENT_CORRIDOR_ENDS], maxX: [VENT_CORRIDOR_ENDS] }
const NEON_OPENING = {
  from: NEON_CORRIDOR_Z - NEON_CORRIDOR_WIDTH / 2,
  to: NEON_CORRIDOR_Z + NEON_CORRIDOR_WIDTH / 2,
}
const VENT_EXIT_ROOM_OPENINGS: WallOpenings = {
  maxX: [VENT_DOOR_OPENING, DUCT_OPENING],
  minX: [NEON_OPENING],
}
const NEON_CORRIDOR_OPENINGS: WallOpenings = { minX: [NEON_OPENING], maxX: [NEON_OPENING] }
const NEON_END_ROOM_OPENINGS: WallOpenings = { maxX: [NEON_OPENING] }
// Niveau -2 : escalier d'arrivée au Sud du hub, couloir noir au Nord
const MINUS2_HUB_OPENINGS: WallOpenings = { minZ: [STAIRWELL_OPENING], maxZ: [CORRIDOR_OPENING] }
// Couloir ouvert aux deux bouts : le hub, puis l'entrée du labyrinthe
const MINUS2_CORRIDOR_OPENINGS: WallOpenings = { minZ: [CORRIDOR_OPENING], maxZ: [CORRIDOR_OPENING] }
// Labyrinthe : ses murs sont les blocs de Maze (épais de 0,8 m, centrés sur
// le pourtour) ; les murs de RoomShell restent cachés dedans. L'ouverture
// d'entrée est un peu plus large que le passage, pour que ses montants
// soient eux aussi cachés dans les blocs (sinon deux faces au même endroit)
const MINUS2_MAZE_OPENINGS: WallOpenings = {
  minZ: [{ from: CORRIDOR_OPENING.from - 0.1, to: CORRIDOR_OPENING.to + 0.1 }],
}

export function Scene() {
  const showSecondRoomShell = useDebugFlag('secondRoomShell')
  const showSightBaffleWalls = useDebugFlag('sightBaffleWalls')
  const showTeddyBear = useDebugFlag('teddyBear')

  return (
    <>
      <color attach="background" args={['#050400']} />
      <fog attach="fog" args={['#050400', FOG_NEAR, FOG_FAR]} />
      {/* Lumière d'ambiance : presque nulle au niveau -2 (le noir des
          conduits, seules les lampes éclairent) */}
      <FloorAmbientLight />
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
      <Level0Objects />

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

      {/* HUB : grande salle à piliers, carrefour des branches gauche et
          droite. */}
      <RoomShell id="hub" bounds={HUB_BOUNDS} openings={HUB_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={HUB_BOUNDS} blockers={HUB_PILLARS} />
      {/* Fond du hub : l'ascenseur (énigme 10), ouvert par le code de
          l'énigme 5, vers le niveau -1 */}
      <ElevatorDoor floor={0} />
      <RoomShell id="elevator-cabin" bounds={ELEVATOR_CABIN_BOUNDS} openings={ELEVATOR_CABIN_OPENINGS} theme={ELEVATOR_THEME} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={ELEVATOR_CABIN_BOUNDS} skin={ELEVATOR_THEME.ceiling} />
      <ElevatorCabins />
      <HubPillars />

      {/* Branche droite, salle 1 : énigme 2, boutons synchronisés */}
      <RoomShell id="sync-buttons-room" bounds={SYNC_ROOM_BOUNDS} openings={SYNC_ROOM_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={SYNC_ROOM_BOUNDS} />
      <SyncButtonsPuzzle />

      {/* Branche droite, salle 2 : future énigme 7 (salles miroir), pour
          l'instant une simple salle derrière la porte des boutons. */}
      <RoomShell id="mirror-room" bounds={MIRROR_ROOM_BOUNDS} openings={MIRROR_ROOM_OPENINGS} />
      {/* Clignote pendant l'alarme (mauvaise réponse) */}
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MIRROR_ROOM_BOUNDS} getPower={choiceRoomPower} />
      {/* Salles de mémoire, au nord (A) et au sud (B) : noires, sauf quand
          chacune a un joueur sur sa plaque au même moment */}
      <RoomShell id="mirror-memory-a" bounds={MIRROR_MEMORY_A_BOUNDS} openings={MIRROR_MEMORY_A_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MIRROR_MEMORY_A_BOUNDS} getPower={memoryRoomPower} />
      <RoomShell id="mirror-memory-b" bounds={MIRROR_MEMORY_B_BOUNDS} openings={MIRROR_MEMORY_B_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MIRROR_MEMORY_B_BOUNDS} getPower={memoryRoomPower} />
      <MirrorPuzzle />

      {/* Derrière la porte de l'énigme 7 : énigme 5b (circuit à reconnecter,
          seconde moitié du code de l'ascenseur) et future clé B */}
      <RoomShell id="code-b-room" bounds={CODE_B_ROOM_BOUNDS} openings={CODE_B_ROOM_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={CODE_B_ROOM_BOUNDS} />
      <CircuitPuzzle />

      {/* Branche gauche, salle A : énigme 3, le conduit. Le massif entre A
          et B est traversé par le couloir de la porte et par le conduit,
          tous deux bas de plafond et sans plafonnier : ils restent
          sombres. */}
      <RoomShell id="vent-room" bounds={VENT_ROOM_BOUNDS} openings={VENT_ROOM_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={VENT_ROOM_BOUNDS} />
      <RoomShell id="vent-duct" bounds={VENT_DUCT_BOUNDS} openings={VENT_DUCT_OPENINGS} theme={DUCT_THEME} />
      <RoomShell id="vent-door-corridor" bounds={VENT_DOOR_CORRIDOR_BOUNDS} openings={VENT_CORRIDOR_OPENINGS} />
      <VentPuzzle />

      {/* Branche gauche, salle B : arrivée du conduit et levier de la
          porte, départ du couloir des néons. */}
      <RoomShell id="vent-exit-room" bounds={VENT_EXIT_ROOM_BOUNDS} openings={VENT_EXIT_ROOM_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={VENT_EXIT_ROOM_BOUNDS} />

      {/* Branche gauche : énigme 8, le couloir des néons. Plafond texturé
          sans dalles : l'éclairage vient des néons pilotés par l'énigme. */}
      <RoomShell id="neon-corridor" bounds={NEON_CORRIDOR_BOUNDS} openings={NEON_CORRIDOR_OPENINGS} />
      <CeilingGrid bounds={NEON_CORRIDOR_BOUNDS} withLights={false} />
      <NeonCorridor />

      {/* Salle C, au bout du couloir : énigme 5a (Lights Out, première
          moitié du code de l'ascenseur) et future clé A */}
      <RoomShell id="neon-end-room" bounds={NEON_END_ROOM_BOUNDS} openings={NEON_END_ROOM_OPENINGS} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={NEON_END_ROOM_BOUNDS} />
      <LightsOutPuzzle />

      {/* Mort du joueur : mise en scène du jumpscare (le monstre attend sous
          le sol, monté dès le départ pour être préchargé et compilé) */}
      {/* NIVEAU -1 ("poolrooms"), bâti loin du niveau 0 à la même hauteur
          (voir MINUS1_OFFSET) : la cabine jumelle et le hub du niveau */}
      <ElevatorDoor floor={-1} />
      <RoomShell id="minus1-cabin" bounds={MINUS1_CABIN_BOUNDS} openings={MINUS1_CABIN_OPENINGS} theme={ELEVATOR_THEME} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MINUS1_CABIN_BOUNDS} skin={ELEVATOR_THEME.ceiling} />
      <RoomShell id="minus1-hub" bounds={MINUS1_HUB_BOUNDS} openings={MINUS1_HUB_OPENINGS} theme={POOL_THEME} height={POOL_ROOM_HEIGHT} floorHoles={MINUS1_HUB_FLOOR_HOLES} />
      <CeilingGrid
        preset={FULLY_LIT_SINGLE_FLICKER}
        bounds={MINUS1_HUB_BOUNDS}
        blockers={MINUS1_HUB_BLOCKERS}
        skin={POOL_THEME.ceiling}
        height={POOL_ROOM_HEIGHT}
      />
      {/* Deux bassins de part et d'autre de l'allée, face à l'ascenseur */}
      {MINUS1_HUB_BASINS.map((basin) => (
        <PoolBasin key={basin.id} {...basin} />
      ))}
      <RoundPillars id="minus1-hub" pillars={MINUS1_HUB_PILLARS} height={POOL_ROOM_HEIGHT} />
      <Minus1Whiteboard />

      {/* Salles provisoires (vides) derrière les trois arches du hub -1 :
          A1 (aile des bassins), B1 (aile technique), F (salle finale) */}
      {/* A1 : toute la salle est un bassin (passerelle courbe, échelles) */}
      <RoomShell
        id="minus1-a1"
        bounds={MINUS1_A1_BOUNDS}
        openings={MINUS1_A1_OPENINGS}
        theme={POOL_THEME}
        height={POOL_ROOM_HEIGHT}
        floorHoles={A1_FLOOR_HOLES}
        showFloor={false}
      />
      <PoolRoomA1 />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MINUS1_A1_BOUNDS} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />
      {/* A2 : la salle des vannes (cuve, cabine vitrée, quai grillagé) */}
      <RoomShell
        id="minus1-a2"
        bounds={MINUS1_A2_BOUNDS}
        openings={MINUS1_A2_OPENINGS}
        theme={POOL_THEME}
        height={POOL_ROOM_HEIGHT}
        floorHoles={MINUS1_A2_FLOOR_HOLES}
        showFloor={false}
      />
      <PoolRoomA2 />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MINUS1_A2_BOUNDS} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />
      {/* A3 : la salle des tuyaux (mezzanine, deux tuyaux, circuit) */}
      <RoomShell
        id="minus1-a3"
        bounds={MINUS1_A3_BOUNDS}
        openings={MINUS1_A3_OPENINGS}
        theme={POOL_THEME}
        height={POOL_ROOM_HEIGHT}
        floorHoles={MINUS1_A3_FLOOR_HOLES}
        showFloor={false}
      />
      <PoolRoomA3 />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MINUS1_A3_BOUNDS} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />
      {/* B1 : la salle des piliers inondée (Entité 66 dans les conduits) */}
      <RoomShell
        id="minus1-b1"
        bounds={MINUS1_B1_BOUNDS}
        openings={MINUS1_B1_OPENINGS}
        theme={POOL_THEME}
        height={POOL_ROOM_HEIGHT}
        floorHoles={B1_FLOOR_HOLES}
      />
      <PoolRoomB1 />
      <CeilingGrid preset={DIM_WITH_OUTAGES} bounds={MINUS1_B1_BOUNDS} blockers={MINUS1_B1_BLOCKERS} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />
      {/* B2 : la salle des pressions (vannes, écluses ; l'Entité 66 y tue) */}
      <RoomShell
        id="minus1-b2"
        bounds={MINUS1_B2_BOUNDS}
        openings={MINUS1_B2_OPENINGS}
        theme={POOL_THEME}
        height={POOL_ROOM_HEIGHT}
        floorHoles={[B2_BASIN]}
      />
      <PoolRoomB2 />
      <CeilingGrid preset={DIM_WITH_OUTAGES} bounds={MINUS1_B2_BOUNDS} blockers={MINUS1_B2_BLOCKERS} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />
      {/* B3 : le puits de lumière (miroirs ; l'Entité 66 y tue aussi) */}
      <RoomShell id="minus1-b3" bounds={MINUS1_B3_BOUNDS} openings={MINUS1_B3_OPENINGS} theme={POOL_THEME} height={POOL_ROOM_HEIGHT} />
      <PoolRoomB3 />
      <CeilingGrid preset={DIM_WITH_OUTAGES} bounds={MINUS1_B3_BOUNDS} blockers={MINUS1_B3_BLOCKERS} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />
      {/* Ronds dans l'eau et éclaboussures (toutes les eaux peu profondes) */}
      <WaterRipples />
      <WaterShadows />
      {/* F : la Grande Bonde, salle finale (bassin, îlot, tunnel de sortie) */}
      <RoomShell
        id="minus1-final"
        bounds={MINUS1_FINAL_BOUNDS}
        openings={MINUS1_FINAL_OPENINGS}
        theme={POOL_THEME}
        height={POOL_ROOM_HEIGHT}
        floorHoles={MINUS1_FINAL_FLOOR_HOLES}
        showFloor={false}
      />
      <PoolRoomF />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={MINUS1_FINAL_BOUNDS} blockers={MINUS1_FINAL_BLOCKERS} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />

      {/* NIVEAU -2 (conduits souterrains), encore plus loin en X (voir
          MINUS2_OFFSET) : le hub (armoire des lampes torches, tableau en
          liège, lampes murales), un court couloir noir, puis le
          labyrinthe généré à chaque partie */}
      <RoomShell id="minus2-hub" bounds={MINUS2_HUB_BOUNDS} openings={MINUS2_HUB_OPENINGS} theme={MINUS2_THEME} />
      <CeilingGrid bounds={MINUS2_HUB_BOUNDS} withLights={false} skin={MINUS2_THEME.ceiling} />
      <RoomShell id="minus2-corridor" bounds={MINUS2_CORRIDOR_BOUNDS} openings={MINUS2_CORRIDOR_OPENINGS} theme={MINUS2_THEME} />
      <CeilingGrid bounds={MINUS2_CORRIDOR_BOUNDS} withLights={false} skin={MINUS2_THEME.ceiling} />
      <RoomShell id="minus2-maze" bounds={MINUS2_MAZE_BOUNDS} openings={MINUS2_MAZE_OPENINGS} theme={MINUS2_THEME} />
      <CeilingGrid bounds={MINUS2_MAZE_BOUNDS} withLights={false} skin={MINUS2_THEME.ceiling} />
      <Maze />
      <MazePipes />
      <MazeSteam />
      <MazeBatteries />
      <TeddyDecoy />
      <DarkEntity />
      <Minus2Hub />
      {/* Faisceaux des lampes torches (la sienne, celle de l'autre joueur) :
          deux vraies lumières, montées une fois pour toutes */}
      <FlashlightRig />

      {/* TEMPORAIRE (dev) : salle de test des animations, ?start=anims */}
      {import.meta.env.DEV && <AnimationTestRoom />}

      <JumpscareMonster />
      <DeathDirector />

      <RemotePlayer />
    </>
  )
}
