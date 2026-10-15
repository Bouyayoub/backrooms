import { ROOM_HEIGHT } from '../scene/dimensions'
import { getZoneBounds } from '../scene/zoneConfig'
import { GRID_SIZE, TILE_COUNT } from './lightsOutState'

export const FLOOR_Y = -ROOM_HEIGHT / 2
const ROOM = getZoneBounds('neon-end-room')
const ROOM_CENTER_Z = (ROOM.minZ + ROOM.maxZ) / 2

// --- Dalles -------------------------------------------------------------------
// Grille au sol, décalée vers l'ouest : on entre par l'est (couloir des
// néons) et l'écran du code est sur le mur ouest, en face.
export const TILE_SIZE = 1.4
export const TILE_HEIGHT = 0.04
const TILE_GAP = 0.15
const TILE_PITCH = TILE_SIZE + TILE_GAP
const GRID_CENTER_X = ROOM.minX + 3.6
export const GRID_BASE_SIZE = GRID_SIZE * TILE_PITCH + TILE_GAP
export const GRID_CENTER = { x: GRID_CENTER_X, z: ROOM_CENTER_Z }

// Numérotation "ligne par ligne" vue depuis l'entrée, face à l'écran
// (regard vers -X) : ligne 0 = la plus proche de l'écran, colonne 0 = à
// gauche (+Z).
export const TILES = Array.from({ length: TILE_COUNT }, (_, index) => {
  const row = Math.floor(index / GRID_SIZE)
  const col = index % GRID_SIZE
  const middle = (GRID_SIZE - 1) / 2
  return {
    x: GRID_CENTER_X + (row - middle) * TILE_PITCH,
    z: ROOM_CENTER_Z - (col - middle) * TILE_PITCH,
  }
})

// --- Écran du code ---------------------------------------------------------------
// Sur le mur ouest (sans ouverture, donc simple plan à x = ROOM.minX),
// tourné vers la salle (+X)
export const SCREEN_POSITION = { x: ROOM.minX, y: FLOOR_Y + 1.7, z: ROOM_CENTER_Z }
