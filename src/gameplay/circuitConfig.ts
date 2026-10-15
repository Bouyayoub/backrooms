import { ROOM_HEIGHT } from '../scene/dimensions'
import { getZoneBounds } from '../scene/zoneConfig'
import { GRID_SIZE, tileCoords } from './circuitState'

export const FLOOR_Y = -ROOM_HEIGHT / 2
export const ROOM = getZoneBounds('code-b-room')
const ROOM_CENTER_Z = (ROOM.minZ + ROOM.maxZ) / 2

// --- Dalles -------------------------------------------------------------------
// On entre par l'ouest (porte de l'énigme 7), l'écran est sur le mur est :
// la grille est un peu décalée vers l'est pour laisser de la place à
// l'entrée et au boîtier source.
export const TILE_SIZE = 1.2
export const TILE_HEIGHT = 0.04
const TILE_GAP = 0.1
export const TILE_PITCH = TILE_SIZE + TILE_GAP
const GRID_CENTER_X = ROOM.minX + 4.3
export const GRID_BASE_SIZE = GRID_SIZE * TILE_PITCH + TILE_GAP
export const GRID_CENTER = { x: GRID_CENTER_X, z: ROOM_CENTER_Z }
// Dessus des dalles : les câbles sont posés dessus
export const TILE_TOP_Y = FLOOR_Y + 0.01 + TILE_HEIGHT

const MIDDLE = (GRID_SIZE - 1) / 2
export function columnX(gx: number) {
  return GRID_CENTER_X + (gx - MIDDLE) * TILE_PITCH
}
export function rowZ(gz: number) {
  return ROOM_CENTER_Z + (gz - MIDDLE) * TILE_PITCH
}
export function tileCenter(index: number) {
  const { gx, gz } = tileCoords(index)
  return { x: columnX(gx), z: rowZ(gz) }
}

// --- Boîtiers ---------------------------------------------------------------------
// Posés au sol juste à côté de la grille : la source à l'ouest de la
// colonne 0, le récepteur à l'est de la dernière colonne, sur les rangées
// tirées par la disposition.
export const BOX_SIZE = 0.4
export const BOX_HEIGHT = 0.5
const BOX_OFFSET = TILE_PITCH / 2 + 0.35
export const SOURCE_BOX_X = columnX(0) - BOX_OFFSET
export const TARGET_BOX_X = columnX(GRID_SIZE - 1) + BOX_OFFSET

// --- Écran du code ---------------------------------------------------------------
// Sur le mur est (sans ouverture, donc simple plan à x = ROOM.maxX), tourné
// vers la salle (-X). Le récepteur lui est relié par un câble au sol puis
// le long du mur.
export const SCREEN_POSITION = { x: ROOM.maxX, y: FLOOR_Y + 1.7, z: ROOM_CENTER_Z }
// Bas du boîtier de l'écran (voir CodeScreen : 0,5 m d'écran + cadre)
export const SCREEN_BOTTOM_Y = SCREEN_POSITION.y - 0.31
