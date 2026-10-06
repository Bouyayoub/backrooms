import { ROOM_WIDTH } from './dimensions'
import { SECRET_WALL_Z } from '../gameplay/secretWallConfig'
import { isDoorOpen } from '../gameplay/doorState'

export type ZoneId = 'spawn' | 'second-room' | 'third-room'

export type ZoneBounds = { minZ: number; maxZ: number }

type ZoneDef = {
  id: ZoneId
  bounds: ZoneBounds
  // Absente pour une zone débloquée dès le départ (le spawn).
  unlocksWhen?: (pos: { x: number; z: number }) => boolean
}

const MAP_FAR_Z = SECRET_WALL_Z + 8

// Modèle standard conservé pour toutes les futures salles : une salle carrée,
// de la même taille que celle du spawn (ROOM_WIDTH × ROOM_WIDTH). Simple et
// léger à charger, quitte à ne pas exploiter toute la portée du brouillard.
export const STANDARD_ZONE_DEPTH = ROOM_WIDTH
const SECOND_ROOM_NEAR_Z = SECRET_WALL_Z
const SECOND_ROOM_FAR_Z = SECRET_WALL_Z - STANDARD_ZONE_DEPTH

// Frontière entre la deuxième et la troisième salle : une porte à ouvrir
// avec une plaque de pression (voir doorPuzzleConfig/Door/PressurePlate),
// pas un simple passage comme le mur secret.
export const DOOR_Z = SECOND_ROOM_FAR_Z
const THIRD_ROOM_FAR_Z = DOOR_Z - STANDARD_ZONE_DEPTH

// Le clamp de déplacement du joueur garde une marge (son rayon de collision)
// par rapport à la frontière de la zone débloquée : sans cette marge de
// déclenchement plus large, le joueur reste coincé juste avant le seuil
// exact et ne l'atteint jamais pour déclencher le déblocage.
const ZONE_UNLOCK_MARGIN = 0.5

// Les zones sont adjacentes dos à dos : la frontière commune (mur secret ou
// porte) n'appartient géométriquement à aucune des deux, chacune s'arrête
// pile à cette frontière et ne pose pas son propre mur de ce côté (voir
// RoomShell : capMinZ/capMaxZ).
export const ZONES: ZoneDef[] = [
  {
    id: 'spawn',
    bounds: { minZ: SECRET_WALL_Z, maxZ: MAP_FAR_Z },
  },
  {
    id: 'second-room',
    bounds: { minZ: SECOND_ROOM_FAR_Z, maxZ: SECOND_ROOM_NEAR_Z },
    // Débloquée dès que le joueur approche le plan du mur secret.
    unlocksWhen: (pos) => pos.z <= SECRET_WALL_Z + ZONE_UNLOCK_MARGIN,
  },
  {
    id: 'third-room',
    bounds: { minZ: THIRD_ROOM_FAR_Z, maxZ: DOOR_Z },
    // Débloquée seulement si la porte est ouverte (plaque de pression
    // actionnée) ET que le joueur approche son plan — sinon la porte fermée
    // bloque physiquement l'accès de toute façon.
    unlocksWhen: (pos) => isDoorOpen() && pos.z <= DOOR_Z + ZONE_UNLOCK_MARGIN,
  },
]

export const INITIAL_UNLOCKED_ZONES: ZoneId[] = ['spawn']

export function getZoneBounds(id: ZoneId): ZoneBounds {
  const zone = ZONES.find((z) => z.id === id)
  if (!zone) throw new Error(`Zone inconnue: ${id}`)
  return zone.bounds
}
