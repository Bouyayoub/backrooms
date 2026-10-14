import { ROOM_WIDTH } from './dimensions'
import { SECRET_WALL_Z } from '../gameplay/secretWallConfig'
import { isDoorOpen } from '../gameplay/doorState'
import { isSyncPassageOpen } from '../gameplay/syncButtonsState'

export type ZoneId =
  | 'spawn'
  | 'second-room'
  | 'hub'
  | 'sync-buttons-room'
  | 'mirror-room'
  | 'vent-room'
  | 'vent-duct'
  | 'vent-door-corridor'
  | 'vent-exit-room'
  | 'neon-corridor'
  | 'neon-end-room'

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

// BRANCHE DROITE, salle 2 : future énigme 7 (salles miroir). Pour l'instant
// une simple salle standard derrière la porte des boutons synchronisés.
const MIRROR_ROOM_BOUNDS: ZoneBounds = {
  minX: SYNC_ROOM_BOUNDS.maxX,
  maxX: SYNC_ROOM_BOUNDS.maxX + STANDARD_ZONE_DEPTH,
  minZ: HUB_EAST_EXIT_Z - STANDARD_ZONE_DEPTH / 2,
  maxZ: HUB_EAST_EXIT_Z + STANDARD_ZONE_DEPTH / 2,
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
]

export const INITIAL_UNLOCKED_ZONES: ZoneId[] = ['spawn']

export function getZoneBounds(id: ZoneId): ZoneBounds {
  const zone = ZONES.find((z) => z.id === id)
  if (!zone) throw new Error(`Zone inconnue: ${id}`)
  return zone.bounds
}
