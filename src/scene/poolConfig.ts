import { FLOOR_Y } from './dimensions'
import { getZoneBounds, type ZoneBounds } from './zoneConfig'

// Bassins d'eau du niveau -1 (poolrooms). Un bassin = un trou dans le sol de
// sa salle (RoomShell `floorHoles`), carrelé à l'intérieur, rempli d'eau
// (PoolBasin). Non accessible : son emprise est un obstacle.

// Profondeur du bassin, et niveau de l'eau sous le sol de la salle
export const BASIN_DEPTH = 1.5
export const WATER_DROP = 0.25
export const BASIN_BOTTOM_Y = FLOOR_Y - BASIN_DEPTH
export const WATER_Y = FLOOR_Y - WATER_DROP

// Un carreau du carrelage des poolrooms (8 × 8 carreaux par image de 1,2 m,
// voir POOL_TILES). Les bords d'un bassin sont calés sur les joints du
// carrelage du sol, sinon le trou couperait des carreaux en deux.
const POOL_TILE = 0.15

// Le motif du sol commence au coin minX / maxZ de la salle (coin UV 0 de
// son plan, voir RoomShell) : on arrondit les distances à ce coin.
function snap(distance: number) {
  return Math.round(distance / POOL_TILE) * POOL_TILE
}

// Rectangle donné en distances depuis les murs de la salle : `fromMinX` /
// `fromMaxZ` (le coin d'origine du carrelage), taille en X et en Z.
function basinIn(room: ZoneBounds, fromMinX: number, fromMaxZ: number, sizeX: number, sizeZ: number): ZoneBounds {
  const minX = room.minX + snap(fromMinX)
  const maxZ = room.maxZ - snap(fromMaxZ)
  return { minX, maxX: minX + snap(sizeX), minZ: maxZ - snap(sizeZ), maxZ }
}

export type PoolBasinDef = { id: string; bounds: ZoneBounds }

// Hub du niveau -1 (16 × 16, porte de l'ascenseur au milieu du mur minZ) :
// un bassin de chaque côté de l'allée centrale, pour voir l'eau dès la
// sortie de l'ascenseur. Allée libre d'environ 6,4 m entre les deux.
const MINUS1_HUB = getZoneBounds('minus1-hub')
const BASIN_WALL_MARGIN = 1.2
const BASIN_WIDTH = 3.6
const BASIN_LENGTH = 9.9
// Distance au mur du fond (maxZ) ; il reste ~3,1 m côté ascenseur
const BASIN_FAR_MARGIN = 3
const HUB_WIDTH = MINUS1_HUB.maxX - MINUS1_HUB.minX

export const MINUS1_HUB_BASINS: PoolBasinDef[] = [
  {
    id: 'minus1-hub-basin-west',
    bounds: basinIn(MINUS1_HUB, BASIN_WALL_MARGIN, BASIN_FAR_MARGIN, BASIN_WIDTH, BASIN_LENGTH),
  },
  {
    id: 'minus1-hub-basin-east',
    bounds: basinIn(MINUS1_HUB, HUB_WIDTH - BASIN_WALL_MARGIN - BASIN_WIDTH, BASIN_FAR_MARGIN, BASIN_WIDTH, BASIN_LENGTH),
  },
]

// Trous du sol du hub (constante de module : RoomShell recalcule son sol si
// la référence change)
export const MINUS1_HUB_FLOOR_HOLES: ZoneBounds[] = MINUS1_HUB_BASINS.map((basin) => basin.bounds)
