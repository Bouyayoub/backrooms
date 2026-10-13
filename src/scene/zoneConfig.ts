import { ROOM_WIDTH } from './dimensions'
import { SECRET_WALL_Z } from '../gameplay/secretWallConfig'
import { isDoorOpen } from '../gameplay/doorState'
import { isSyncPassageOpen } from '../gameplay/syncButtonsState'

export type ZoneId = 'spawn' | 'second-room' | 'hub' | 'sync-buttons-room' | 'mirror-room'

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
// Ouverture (sans porte) du hub vers la branche droite, au milieu du mur est.
export const HUB_EXIT_WIDTH = 2
export const HUB_EAST_EXIT_Z = (HUB_BOUNDS.minZ + HUB_BOUNDS.maxZ) / 2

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
]

export const INITIAL_UNLOCKED_ZONES: ZoneId[] = ['spawn']

export function getZoneBounds(id: ZoneId): ZoneBounds {
  const zone = ZONES.find((z) => z.id === id)
  if (!zone) throw new Error(`Zone inconnue: ${id}`)
  return zone.bounds
}
