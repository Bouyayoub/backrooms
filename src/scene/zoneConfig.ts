import { ROOM_WIDTH, WALL_THICKNESS } from './dimensions'
import { SECRET_WALL_Z } from '../gameplay/secretWallConfig'
import { isDoorOpen } from '../gameplay/doorState'
import { isSyncPassageOpen } from '../gameplay/syncButtonsState'
import { isMirrorSolved } from '../gameplay/mirrorState'
import { isElevatorUnlocked } from '../gameplay/elevatorState'
import { isB2ExitOpen } from '../gameplay/b2Exit'

export type ZoneId =
  | 'spawn'
  | 'second-room'
  | 'hub'
  | 'sync-buttons-room'
  | 'mirror-room'
  | 'mirror-memory-a'
  | 'mirror-memory-b'
  | 'code-b-room'
  | 'vent-room'
  | 'vent-duct'
  | 'vent-door-corridor'
  | 'vent-exit-room'
  | 'neon-corridor'
  | 'neon-end-room'
  | 'elevator-cabin'
  | 'minus1-cabin'
  | 'minus1-hub'
  | 'minus1-a1'
  | 'minus1-a2'
  | 'minus1-a3'
  | 'minus1-b1'
  | 'minus1-b2'
  | 'minus1-b3'
  | 'minus1-final'
  | 'minus2-hub'
  | 'minus2-corridor'
  | 'minus2-side-a-west'
  | 'minus2-side-a-east'
  | 'minus2-side-b-west'
  | 'minus2-side-b-east'
  // Développement seulement : salle de test des animations (?start=anims)
  | 'anim-test'

// Une zone est un rectangle au sol (vu de dessus) : les salles n'ont plus
// toutes la même largeur (le hub est deux fois plus large que le couloir du
// départ), et la carte s'étend maintenant aussi sur les côtés (branches).
export type ZoneBounds = { minX: number; maxX: number; minZ: number; maxZ: number }

type ZoneDef = {
  id: ZoneId
  bounds: ZoneBounds
  // Absente pour une zone débloquée dès le départ (le spawn).
  unlocksWhen?: (pos: { x: number; z: number }) => boolean
}

const HALF_ROOM = ROOM_WIDTH / 2
const MAP_FAR_Z = SECRET_WALL_Z + 8

// Modèle standard des petites salles : un carré de ROOM_WIDTH de côté.
export const STANDARD_ZONE_DEPTH = ROOM_WIDTH
const SECOND_ROOM_NEAR_Z = SECRET_WALL_Z
const SECOND_ROOM_FAR_Z = SECRET_WALL_Z - STANDARD_ZONE_DEPTH

// Frontière entre la deuxième salle et le hub : le sas à double plaque
// (voir doorPuzzleConfig/Door/PressurePlate).
export const DOOR_Z = SECOND_ROOM_FAR_Z

// HUB : grande salle à piliers, carrefour des branches gauche et droite.
export const HUB_SIZE = 16
const HUB_BOUNDS: ZoneBounds = {
  minX: -HUB_SIZE / 2,
  maxX: HUB_SIZE / 2,
  minZ: DOOR_Z - HUB_SIZE,
  maxZ: DOOR_Z,
}
// Ouvertures (sans porte) du hub vers les branches droite et gauche, au
// milieu des murs est et ouest.
export const HUB_EXIT_WIDTH = 2
export const HUB_EAST_EXIT_Z = (HUB_BOUNDS.minZ + HUB_BOUNDS.maxZ) / 2
export const HUB_WEST_EXIT_Z = HUB_EAST_EXIT_Z

// BRANCHE DROITE, salle 1 : énigme 2 (boutons synchronisés). Grande salle
// collée au mur est du hub, centrée sur son ouverture.
const SYNC_ROOM_WIDTH = 12 // en X
const SYNC_ROOM_DEPTH = 14 // en Z
const SYNC_ROOM_BOUNDS: ZoneBounds = {
  minX: HUB_BOUNDS.maxX,
  maxX: HUB_BOUNDS.maxX + SYNC_ROOM_WIDTH,
  minZ: HUB_EAST_EXIT_Z - SYNC_ROOM_DEPTH / 2,
  maxZ: HUB_EAST_EXIT_Z + SYNC_ROOM_DEPTH / 2,
}

// BRANCHE DROITE, énigme 7 (salles miroir) : la salle du choix (4 socles),
// derrière la porte des boutons synchronisés, encadrée au nord et au sud
// par deux salles de mémoire jumelles.
const MIRROR_ROOM_SIZE = 10
const MIRROR_ROOM_BOUNDS: ZoneBounds = {
  minX: SYNC_ROOM_BOUNDS.maxX,
  maxX: SYNC_ROOM_BOUNDS.maxX + MIRROR_ROOM_SIZE,
  minZ: HUB_EAST_EXIT_Z - MIRROR_ROOM_SIZE / 2,
  maxZ: HUB_EAST_EXIT_Z + MIRROR_ROOM_SIZE / 2,
}
export const MIRROR_CENTER_X = (MIRROR_ROOM_BOUNDS.minX + MIRROR_ROOM_BOUNDS.maxX) / 2
// Passages (sans porte) vers les salles de mémoire, au milieu des murs nord
// et sud de la salle du choix
export const MIRROR_MEMORY_OPENING_WIDTH = 2
const MEMORY_ROOM_WIDTH = 8 // en X
const MEMORY_ROOM_DEPTH = 6 // en Z
// A au nord (+Z), B au sud (-Z), symétriques par rapport à la salle du choix
const MIRROR_MEMORY_A_BOUNDS: ZoneBounds = {
  minX: MIRROR_CENTER_X - MEMORY_ROOM_WIDTH / 2,
  maxX: MIRROR_CENTER_X + MEMORY_ROOM_WIDTH / 2,
  minZ: MIRROR_ROOM_BOUNDS.maxZ,
  maxZ: MIRROR_ROOM_BOUNDS.maxZ + MEMORY_ROOM_DEPTH,
}
const MIRROR_MEMORY_B_BOUNDS: ZoneBounds = {
  minX: MIRROR_CENTER_X - MEMORY_ROOM_WIDTH / 2,
  maxX: MIRROR_CENTER_X + MEMORY_ROOM_WIDTH / 2,
  minZ: MIRROR_ROOM_BOUNDS.minZ - MEMORY_ROOM_DEPTH,
  maxZ: MIRROR_ROOM_BOUNDS.minZ,
}

// Derrière la porte de la salle du choix : future moitié de code B (5b) et
// clé B. Pour l'instant une salle simple.
export const MIRROR_DOOR_Z = HUB_EAST_EXIT_Z
const CODE_B_ROOM_BOUNDS: ZoneBounds = {
  minX: MIRROR_ROOM_BOUNDS.maxX,
  maxX: MIRROR_ROOM_BOUNDS.maxX + STANDARD_ZONE_DEPTH,
  minZ: MIRROR_DOOR_Z - STANDARD_ZONE_DEPTH / 2,
  maxZ: MIRROR_DOOR_Z + STANDARD_ZONE_DEPTH / 2,
}

// BRANCHE GAUCHE : énigme 3 (conduit). Deux salles séparées par un
// massif de VENT_BLOCK_DEPTH mètres, traversé par deux passages :
// - un couloir fermé par une porte (côté salle A), qui s'ouvre avec un
//   levier situé côté salle B ;
// - un conduit d'aération bas (à franchir accroupi), fermé côté salle A par
//   une grille qu'un joueur doit maintenir levée avec une manivelle.
const VENT_ROOM_WIDTH = 10 // en X
const VENT_ROOM_DEPTH = 12 // en Z
const VENT_ROOM_BOUNDS: ZoneBounds = {
  minX: HUB_BOUNDS.minX - VENT_ROOM_WIDTH,
  maxX: HUB_BOUNDS.minX,
  minZ: HUB_WEST_EXIT_Z - VENT_ROOM_DEPTH / 2,
  maxZ: HUB_WEST_EXIT_Z + VENT_ROOM_DEPTH / 2,
}
const VENT_BLOCK_DEPTH = 5
const VENT_BLOCK_MIN_X = VENT_ROOM_BOUNDS.minX - VENT_BLOCK_DEPTH

// Couloir de la porte, aligné sur l'entrée depuis le hub.
export const VENT_DOOR_WIDTH = 1.2
export const VENT_DOOR_Z = HUB_WEST_EXIT_Z
const VENT_DOOR_CORRIDOR_BOUNDS: ZoneBounds = {
  minX: VENT_BLOCK_MIN_X,
  maxX: VENT_ROOM_BOUNDS.minX,
  minZ: VENT_DOOR_Z - VENT_DOOR_WIDTH / 2,
  maxZ: VENT_DOOR_Z + VENT_DOOR_WIDTH / 2,
}

// Conduit : 1 m de large, plus au nord.
export const DUCT_WIDTH = 1
export const DUCT_Z = HUB_WEST_EXIT_Z + 4
const VENT_DUCT_BOUNDS: ZoneBounds = {
  minX: VENT_BLOCK_MIN_X,
  maxX: VENT_ROOM_BOUNDS.minX,
  minZ: DUCT_Z - DUCT_WIDTH / 2,
  maxZ: DUCT_Z + DUCT_WIDTH / 2,
}

// Salle B, derrière le massif. Pour l'instant une salle simple : le couloir
// des néons (énigme 8) partira d'ici.
const VENT_EXIT_ROOM_BOUNDS: ZoneBounds = {
  minX: VENT_BLOCK_MIN_X - STANDARD_ZONE_DEPTH,
  maxX: VENT_BLOCK_MIN_X,
  minZ: HUB_WEST_EXIT_Z - 5,
  maxZ: HUB_WEST_EXIT_Z + 5,
}

// BRANCHE GAUCHE, suite : énigme 8 (couloir des néons). Long couloir
// étroit qui part du mur ouest de la salle B, puis salle C au bout (future
// moitié de code 5a + clé A).
export const NEON_CORRIDOR_LENGTH = 24
export const NEON_CORRIDOR_WIDTH = 2
export const NEON_CORRIDOR_Z = HUB_WEST_EXIT_Z
const NEON_CORRIDOR_BOUNDS: ZoneBounds = {
  minX: VENT_EXIT_ROOM_BOUNDS.minX - NEON_CORRIDOR_LENGTH,
  maxX: VENT_EXIT_ROOM_BOUNDS.minX,
  minZ: NEON_CORRIDOR_Z - NEON_CORRIDOR_WIDTH / 2,
  maxZ: NEON_CORRIDOR_Z + NEON_CORRIDOR_WIDTH / 2,
}
const NEON_END_ROOM_BOUNDS: ZoneBounds = {
  minX: NEON_CORRIDOR_BOUNDS.minX - STANDARD_ZONE_DEPTH,
  maxX: NEON_CORRIDOR_BOUNDS.minX,
  minZ: NEON_CORRIDOR_Z - STANDARD_ZONE_DEPTH / 2,
  maxZ: NEON_CORRIDOR_Z + STANDARD_ZONE_DEPTH / 2,
}

// ASCENSEUR (énigme 10) : au fond du hub (mur minZ), au bout de l'allée
// centrale entre les piliers. La cabine est une petite salle derrière la
// porte ; elle s'ouvre avec le code de l'énigme 5.
export const ELEVATOR_X = 0
export const ELEVATOR_DOOR_Z = HUB_BOUNDS.minZ
export const ELEVATOR_DOOR_WIDTH = 1.4
// Intérieur carré : le mur de la porte est épais (WALL_THICKNESS), sa face
// avance d'une demi-épaisseur dans la cabine ; les autres murs sont de
// simples plans
const ELEVATOR_CABIN_WIDTH = 2.6 // en X
const ELEVATOR_CABIN_DEPTH = ELEVATOR_CABIN_WIDTH + WALL_THICKNESS / 2 // en Z
const ELEVATOR_CABIN_BOUNDS: ZoneBounds = {
  minX: ELEVATOR_X - ELEVATOR_CABIN_WIDTH / 2,
  maxX: ELEVATOR_X + ELEVATOR_CABIN_WIDTH / 2,
  minZ: ELEVATOR_DOOR_Z - ELEVATOR_CABIN_DEPTH,
  maxZ: ELEVATOR_DOOR_Z,
}

// NIVEAU -1 : l'ascenseur descend de niveau en niveau (0, -1, puis plus
// tard -2...). Tout le jeu est construit à une seule hauteur (sols,
// colliders et caméra calés dessus) : le niveau -1 est donc bâti à la même
// hauteur, mais loin sur la carte (le brouillard empêche de voir l'un depuis
// l'autre), et le trajet en ascenseur est simulé : portes fermées, le joueur
// passe d'une cabine à sa jumelle identique du niveau -1 (même position
// relative). Tout le niveau -1 est décalé de MINUS1_OFFSET par rapport au
// niveau 0.
export const MINUS1_OFFSET = { x: 200, z: 0 }
function offsetBounds(bounds: ZoneBounds): ZoneBounds {
  return {
    minX: bounds.minX + MINUS1_OFFSET.x,
    maxX: bounds.maxX + MINUS1_OFFSET.x,
    minZ: bounds.minZ + MINUS1_OFFSET.z,
    maxZ: bounds.maxZ + MINUS1_OFFSET.z,
  }
}
const MINUS1_CABIN_BOUNDS = offsetBounds(ELEVATOR_CABIN_BOUNDS)
// Hub du niveau -1 ("poolrooms") : même emprise que le hub du niveau 0,
// devant la porte de l'ascenseur (au +Z de la cabine)
const MINUS1_HUB_BOUNDS = offsetBounds(HUB_BOUNDS)
// Salles autour du hub -1 (provisoires : vides pour l'instant, voir la map
// des poolrooms). En sortant de l'ascenseur (regard vers +Z) : l'aile des
// bassins à gauche (+X, A1), l'aile technique à droite (-X, B1), la salle
// finale au fond (+Z, F). Elles s'ouvrent par des arches (voir poolConfig).
const MINUS1_SIDE_ROOM_WIDTH = 14 // en X
const MINUS1_A1_BOUNDS: ZoneBounds = {
  minX: MINUS1_HUB_BOUNDS.maxX,
  maxX: MINUS1_HUB_BOUNDS.maxX + MINUS1_SIDE_ROOM_WIDTH,
  minZ: MINUS1_HUB_BOUNDS.minZ,
  maxZ: MINUS1_HUB_BOUNDS.maxZ,
}
// Aile des bassins, dans le prolongement de A1 vers +X : A2 (salle des
// vannes) puis A3 (salle des tuyaux)
// A2 : 10 × 9 m, calée sur le coin minZ de A1 (son arche d'entrée)
const MINUS1_A2_BOUNDS: ZoneBounds = {
  minX: MINUS1_A1_BOUNDS.maxX,
  maxX: MINUS1_A1_BOUNDS.maxX + 10,
  minZ: MINUS1_HUB_BOUNDS.minZ,
  maxZ: MINUS1_HUB_BOUNDS.minZ + 9,
}
// A3 : 10 × 9,6 m (salle des tuyaux), derrière le quai de A2
const MINUS1_A3_BOUNDS: ZoneBounds = {
  minX: MINUS1_A2_BOUNDS.maxX,
  maxX: MINUS1_A2_BOUNDS.maxX + 10,
  minZ: MINUS1_HUB_BOUNDS.minZ,
  maxZ: MINUS1_HUB_BOUNDS.minZ + 9.6,
}
const MINUS1_B1_BOUNDS: ZoneBounds = {
  minX: MINUS1_HUB_BOUNDS.minX - MINUS1_SIDE_ROOM_WIDTH,
  maxX: MINUS1_HUB_BOUNDS.minX,
  minZ: MINUS1_HUB_BOUNDS.minZ,
  maxZ: MINUS1_HUB_BOUNDS.maxZ,
}
// B2 (salle des pressions) : 14 × 12 m, derrière l'arche du mur Ouest de B1
// (côté ascenseur), calée sur le mur minZ commun
const MINUS1_B2_BOUNDS: ZoneBounds = {
  minX: MINUS1_B1_BOUNDS.minX - 14,
  maxX: MINUS1_B1_BOUNDS.minX,
  minZ: MINUS1_HUB_BOUNDS.minZ,
  maxZ: MINUS1_HUB_BOUNDS.minZ + 12,
}
// B3 (PROVISOIRE, vide) : derrière la grille de sortie du mur Ouest de B2
// (arche à 9,4 m du mur minZ). Taille à revoir en construisant B3.
const MINUS1_B3_BOUNDS: ZoneBounds = {
  minX: MINUS1_B2_BOUNDS.minX - 12,
  maxX: MINUS1_B2_BOUNDS.minX,
  minZ: MINUS1_B2_BOUNDS.minZ + 4,
  maxZ: MINUS1_B2_BOUNDS.minZ + 16,
}
const MINUS1_FINAL_SIZE = 20
// Salle de test des animations : très loin de tout (x 600), atteinte
// uniquement par le départ de debug ?start=anims
export const ANIM_TEST_BOUNDS: ZoneBounds = { minX: 600, maxX: 628, minZ: -10, maxZ: 10 }

const MINUS1_FINAL_BOUNDS: ZoneBounds = {
  minX: (MINUS1_HUB_BOUNDS.minX + MINUS1_HUB_BOUNDS.maxX) / 2 - MINUS1_FINAL_SIZE / 2,
  maxX: (MINUS1_HUB_BOUNDS.minX + MINUS1_HUB_BOUNDS.maxX) / 2 + MINUS1_FINAL_SIZE / 2,
  minZ: MINUS1_HUB_BOUNDS.maxZ,
  maxZ: MINUS1_HUB_BOUNDS.maxZ + MINUS1_FINAL_SIZE,
}

// NIVEAU -2 (étage de filtration souterrain) : même principe, encore plus
// loin en X. On y arrive par l'escalier de la salle F (fondu au noir, voir
// floorTransition). Hub : petite salle de béton sombre (lampes torches,
// tableau en liège) ; au Nord, le couloir sans lumière vers le futur
// labyrinthe de tuyaux (provisoire : un simple couloir de test).
export const MINUS2_OFFSET = { x: 400, z: 0 }
const MINUS2_HUB_WIDTH = 7 // en X
const MINUS2_HUB_DEPTH = 8 // en Z
const MINUS2_HUB_BOUNDS: ZoneBounds = {
  minX: MINUS2_OFFSET.x - MINUS2_HUB_WIDTH / 2,
  maxX: MINUS2_OFFSET.x + MINUS2_HUB_WIDTH / 2,
  minZ: MINUS2_OFFSET.z - MINUS2_HUB_DEPTH / 2,
  maxZ: MINUS2_OFFSET.z + MINUS2_HUB_DEPTH / 2,
}
// Entrée du couloir, au milieu du mur Nord (+Z) du hub
export const MINUS2_CORRIDOR_X = MINUS2_OFFSET.x
export const MINUS2_CORRIDOR_WIDTH = 2.2
const MINUS2_CORRIDOR_LENGTH = 24
const MINUS2_CORRIDOR_BOUNDS: ZoneBounds = {
  minX: MINUS2_CORRIDOR_X - MINUS2_CORRIDOR_WIDTH / 2,
  maxX: MINUS2_CORRIDOR_X + MINUS2_CORRIDOR_WIDTH / 2,
  minZ: MINUS2_HUB_BOUNDS.maxZ,
  maxZ: MINUS2_HUB_BOUNDS.maxZ + MINUS2_CORRIDOR_LENGTH,
}

// PROVISOIRE (test de l'entité du noir, remplacé par le labyrinthe) : deux
// croisements sur le couloir, chacun avec un bout de couloir noir de chaque
// côté (à mi-chemin, et en T au fond). L'entité traverse d'un côté à
// l'autre quand le faisceau éclaire le croisement.
const MINUS2_SIDE_LENGTH = 5
export const MINUS2_CROSSING_ZS = [MINUS2_CORRIDOR_BOUNDS.minZ + 11, MINUS2_CORRIDOR_BOUNDS.maxZ - MINUS2_CORRIDOR_WIDTH / 2]
function sideBounds(z: number, side: -1 | 1): ZoneBounds {
  const near = side < 0 ? MINUS2_CORRIDOR_BOUNDS.minX : MINUS2_CORRIDOR_BOUNDS.maxX
  return {
    minX: side < 0 ? near - MINUS2_SIDE_LENGTH : near,
    maxX: side < 0 ? near : near + MINUS2_SIDE_LENGTH,
    minZ: z - MINUS2_CORRIDOR_WIDTH / 2,
    maxZ: z + MINUS2_CORRIDOR_WIDTH / 2,
  }
}
export const MINUS2_TEST_SIDES: { id: ZoneId; bounds: ZoneBounds; side: -1 | 1 }[] = [
  { id: 'minus2-side-a-west', bounds: sideBounds(MINUS2_CROSSING_ZS[0], -1), side: -1 },
  { id: 'minus2-side-a-east', bounds: sideBounds(MINUS2_CROSSING_ZS[0], 1), side: 1 },
  { id: 'minus2-side-b-west', bounds: sideBounds(MINUS2_CROSSING_ZS[1], -1), side: -1 },
  { id: 'minus2-side-b-east', bounds: sideBounds(MINUS2_CROSSING_ZS[1], 1), side: 1 },
]

// Arrivée au -2 (et réapparition après une mort au -2) : au pied de
// l'escalier qui descend des poolrooms (mur Sud du hub), regard vers +Z
export const MINUS2_ARRIVAL = { x: MINUS2_OFFSET.x, z: MINUS2_HUB_BOUNDS.minZ + 1.6, yaw: Math.PI }

// Bandes de X de chaque niveau (voir la réapparition après une mort)
export const MINUS1_MIN_X = MINUS1_OFFSET.x - 50
export const MINUS2_MIN_X = MINUS2_OFFSET.x - 50

export function isOnMinus1(x: number) {
  return x >= MINUS1_MIN_X && x < MINUS2_MIN_X
}

export function isOnMinus2(x: number) {
  return x >= MINUS2_MIN_X && x < MINUS2_OFFSET.x + 150
}

// Réapparition après une mort au niveau -1 : à la sortie de l'ascenseur, dos
// à la porte (regard vers +Z, yaw = π ; même convention que le joueur)
export const MINUS1_RESPAWN = { x: ELEVATOR_X + MINUS1_OFFSET.x, z: ELEVATOR_DOOR_Z + MINUS1_OFFSET.z + 2, yaw: Math.PI }

// Le joueur (son centre) ne peut pas sortir des zones débloquées : sans
// cette marge de déclenchement, il resterait coincé juste avant le seuil
// exact d'une frontière et ne débloquerait jamais la zone suivante.
const ZONE_UNLOCK_MARGIN = 0.5

// Les zones sont adjacentes bord à bord : la frontière commune (mur secret,
// porte, ouverture) n'appartient géométriquement à aucune des deux.
export const ZONES: ZoneDef[] = [
  {
    id: 'spawn',
    bounds: { minX: -HALF_ROOM, maxX: HALF_ROOM, minZ: SECRET_WALL_Z, maxZ: MAP_FAR_Z },
  },
  {
    id: 'second-room',
    bounds: { minX: -HALF_ROOM, maxX: HALF_ROOM, minZ: SECOND_ROOM_FAR_Z, maxZ: SECOND_ROOM_NEAR_Z },
    // Débloquée dès que le joueur approche le plan du mur secret.
    unlocksWhen: (pos) => pos.z <= SECRET_WALL_Z + ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'hub',
    bounds: HUB_BOUNDS,
    // Seulement si la porte du sas est ouverte ET que le joueur approche son
    // plan — sinon la porte fermée bloque physiquement l'accès de toute façon.
    unlocksWhen: (pos) => isDoorOpen() && pos.z <= DOOR_Z + ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'sync-buttons-room',
    bounds: SYNC_ROOM_BOUNDS,
    // Ouverture libre : débloquée en approchant le mur est du hub.
    unlocksWhen: (pos) => pos.x >= HUB_BOUNDS.maxX - ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'mirror-room',
    bounds: MIRROR_ROOM_BOUNDS,
    unlocksWhen: (pos) => isSyncPassageOpen() && pos.x >= SYNC_ROOM_BOUNDS.maxX - ZONE_UNLOCK_MARGIN,
  },
  {
    // Passages libres : débloquées en approchant le mur nord / sud
    id: 'mirror-memory-a',
    bounds: MIRROR_MEMORY_A_BOUNDS,
    unlocksWhen: (pos) => pos.x >= MIRROR_ROOM_BOUNDS.minX && pos.z >= MIRROR_ROOM_BOUNDS.maxZ - ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'mirror-memory-b',
    bounds: MIRROR_MEMORY_B_BOUNDS,
    unlocksWhen: (pos) => pos.x >= MIRROR_ROOM_BOUNDS.minX && pos.z <= MIRROR_ROOM_BOUNDS.minZ + ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'code-b-room',
    bounds: CODE_B_ROOM_BOUNDS,
    unlocksWhen: (pos) => isMirrorSolved() && pos.x >= MIRROR_ROOM_BOUNDS.maxX - ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'vent-room',
    bounds: VENT_ROOM_BOUNDS,
    // Ouverture libre : débloquée en approchant le mur ouest du hub.
    unlocksWhen: (pos) => pos.x <= HUB_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    // La grille fermée (un collider) bloque physiquement l'entrée : la zone
    // peut se débloquer dès qu'on approche du mur.
    id: 'vent-duct',
    bounds: VENT_DUCT_BOUNDS,
    unlocksWhen: (pos) => pos.x <= VENT_ROOM_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    // Praticable des deux côtés jusqu'à la porte : depuis la salle B (on
    // doit pouvoir s'approcher de la porte fermée), et depuis la salle A une
    // fois la porte ouverte. La porte fermée (un collider) bloque le reste.
    id: 'vent-door-corridor',
    bounds: VENT_DOOR_CORRIDOR_BOUNDS,
    unlocksWhen: (pos) => pos.x <= VENT_ROOM_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'vent-exit-room',
    bounds: VENT_EXIT_ROOM_BOUNDS,
    unlocksWhen: (pos) => pos.x <= VENT_BLOCK_MIN_X + ZONE_UNLOCK_MARGIN,
  },
  {
    // Ouvert en permanence : le danger est l'obscurité, pas une porte.
    id: 'neon-corridor',
    bounds: NEON_CORRIDOR_BOUNDS,
    unlocksWhen: (pos) => pos.x <= VENT_EXIT_ROOM_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'neon-end-room',
    bounds: NEON_END_ROOM_BOUNDS,
    unlocksWhen: (pos) => pos.x <= NEON_CORRIDOR_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    // La porte fermée (un collider) bloque l'accès : débloquée une fois le
    // bon code entré, en approchant de la porte (test en X aussi : la salle
    // de mémoire B descend plus bas en Z que le hub)
    id: 'elevator-cabin',
    bounds: ELEVATOR_CABIN_BOUNDS,
    unlocksWhen: (pos) =>
      isElevatorUnlocked() &&
      pos.z <= ELEVATOR_DOOR_Z + ZONE_UNLOCK_MARGIN &&
      Math.abs(pos.x - ELEVATOR_X) <= ELEVATOR_DOOR_WIDTH / 2 + ZONE_UNLOCK_MARGIN,
  },
  {
    // Atteinte uniquement par le trajet en ascenseur : débloquée dès que le
    // joueur y est téléporté
    id: 'minus1-cabin',
    bounds: MINUS1_CABIN_BOUNDS,
    unlocksWhen: (pos) => isInside(pos, MINUS1_CABIN_BOUNDS),
  },
  {
    // La porte fermée (un collider) bloque l'accès depuis la cabine
    id: 'minus1-hub',
    bounds: MINUS1_HUB_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && pos.z >= MINUS1_HUB_BOUNDS.minZ - ZONE_UNLOCK_MARGIN,
  },
  // Arches libres : débloquées en approchant le mur du hub
  {
    id: 'minus1-a1',
    bounds: MINUS1_A1_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && pos.x >= MINUS1_HUB_BOUNDS.maxX - ZONE_UNLOCK_MARGIN,
  },
  // A2 et A3 : arches libres, débloquées en approchant le mur qui les sépare
  // de la salle précédente
  {
    id: 'minus1-a2',
    bounds: MINUS1_A2_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && pos.x >= MINUS1_A1_BOUNDS.maxX - ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'minus1-a3',
    bounds: MINUS1_A3_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && pos.x >= MINUS1_A2_BOUNDS.maxX - ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'minus1-b1',
    bounds: MINUS1_B1_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && pos.x <= MINUS1_HUB_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    // Arche libre du mur Ouest de B1
    id: 'minus1-b2',
    bounds: MINUS1_B2_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && pos.x <= MINUS1_B1_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    // La grille de sortie de B2 (un collider) bloque le passage tant que le
    // fusible n'est pas branché
    id: 'minus1-b3',
    bounds: MINUS1_B3_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && isB2ExitOpen() && pos.x <= MINUS1_B2_BOUNDS.minX + ZONE_UNLOCK_MARGIN,
  },
  {
    // Salle finale : ouverte dès le départ
    id: 'minus1-final',
    bounds: MINUS1_FINAL_BOUNDS,
    unlocksWhen: (pos) => isOnMinus1(pos.x) && pos.z >= MINUS1_HUB_BOUNDS.maxZ - ZONE_UNLOCK_MARGIN,
  },
  {
    // Atteint uniquement par l'escalier de la salle F (téléportation)
    id: 'minus2-hub',
    bounds: MINUS2_HUB_BOUNDS,
    unlocksWhen: (pos) => isInside(pos, MINUS2_HUB_BOUNDS),
  },
  {
    // Le couloir noir : ouvert à tous ; sans lampe, c'est le noir complet
    // (l'entité attaque, voir DarkEntity)
    id: 'minus2-corridor',
    bounds: MINUS2_CORRIDOR_BOUNDS,
    unlocksWhen: (pos) => isOnMinus2(pos.x) && pos.z >= MINUS2_HUB_BOUNDS.maxZ - ZONE_UNLOCK_MARGIN,
  },
  // Bouts de couloir de test : depuis le couloir
  ...MINUS2_TEST_SIDES.map(({ id, bounds }) => ({
    id,
    bounds,
    unlocksWhen: (pos: { x: number; z: number }) =>
      pos.x >= bounds.minX - ZONE_UNLOCK_MARGIN &&
      pos.x <= bounds.maxX + ZONE_UNLOCK_MARGIN &&
      pos.z >= bounds.minZ &&
      pos.z <= bounds.maxZ,
  })),
  {
    // Jamais débloquée en jeu : seulement par le départ ?start=anims
    id: 'anim-test',
    bounds: ANIM_TEST_BOUNDS,
    unlocksWhen: () => false,
  },
]

function isInside(pos: { x: number; z: number }, bounds: ZoneBounds) {
  return pos.x >= bounds.minX && pos.x <= bounds.maxX && pos.z >= bounds.minZ && pos.z <= bounds.maxZ
}

export const INITIAL_UNLOCKED_ZONES: ZoneId[] = ['spawn']

// Zone qui contient le point (la première trouvée si le point est sur une
// frontière), ou null hors de toute zone
export function zoneAtPoint(x: number, z: number): ZoneId | null {
  return ZONES.find((zone) => isInside({ x, z }, zone.bounds))?.id ?? null
}

export function getZoneBounds(id: ZoneId): ZoneBounds {
  const zone = ZONES.find((z) => z.id === id)
  if (!zone) throw new Error(`Zone inconnue: ${id}`)
  return zone.bounds
}
