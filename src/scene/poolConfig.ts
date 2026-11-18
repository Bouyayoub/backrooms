import { FLOOR_Y } from './dimensions'
import { getZoneBounds, type ZoneBounds } from './zoneConfig'
import type { WallArch, WallOpening } from './RoomShell'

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

export type PoolBasinDef = {
  id: string
  bounds: ZoneBounds
  // false : fosse vide (pas d'eau ni de caustiques)
  water?: boolean
  // true : on peut y descendre (pas d'obstacle autour, le fond porte le
  // joueur) ; sinon toute l'emprise est un obstacle
  enterable?: boolean
  // Fond et surface de l'eau (par défaut : BASIN_BOTTOM_Y et WATER_Y)
  bottomY?: number
  waterY?: number
  // Teinte de l'eau : 'clear' (piscine) ou 'murky' (eau stagnante)
  waterStyle?: 'clear' | 'murky'
  // Déclare le volume d'eau (water.ts) : on peut y patauger ou y nager
  registerWater?: boolean
}

// Hub du niveau -1 (16 × 16, porte de l'ascenseur au milieu du mur minZ) :
// un bassin de chaque côté de l'allée centrale, pour voir l'eau dès la
// sortie de l'ascenseur. Allée libre d'environ 6,4 m entre les deux. Au
// fond, une bande libre de 4,5 m : le carrefour des trois arches.
const MINUS1_HUB = getZoneBounds('minus1-hub')
const BASIN_WALL_MARGIN = 1.2
const BASIN_WIDTH = 3.6
const BASIN_LENGTH = 8.4
// Distance au mur du fond (maxZ) ; il reste ~3,1 m côté ascenseur
export const BASIN_FAR_MARGIN = 4.5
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

// ARCHES des poolrooms (passages sans porte, haut en demi-cercle, voir
// RoomShell) : 2,5 m de large, la courbe commence à 2,3 m (sommet à 3,55 m)
const ARCH_WIDTH = 2.5
export const POOL_ARCH: WallArch = { springHeight: 2.3 }

export function archAt(center: number): WallOpening {
  return { from: center - ARCH_WIDTH / 2, to: center + ARCH_WIDTH / 2, arch: POOL_ARCH }
}

// Les trois sorties du hub -1, dans la bande libre du fond : vers A1 et B1
// (murs latéraux, même position en Z) et vers la salle finale (mur du fond)
const FAR_STRIP_CENTER_Z = MINUS1_HUB.maxZ - BASIN_FAR_MARGIN / 2
export const MINUS1_SIDE_ARCH = archAt(FAR_STRIP_CENTER_Z)
export const MINUS1_FINAL_ARCH = archAt((MINUS1_HUB.minX + MINUS1_HUB.maxX) / 2)

// PILIERS RONDS carrelés. Rayon choisi pour que le tour fasse 3 m pile,
// soit 20 carreaux : pas de carreau coupé à la jointure de la texture.
export const POOL_PILLAR_RADIUS = 3 / (2 * Math.PI)
export type PillarSpot = { x: number; z: number }

// Hub -1 : quatre piliers qui encadrent l'allée, alignés sur le bord
// intérieur des bassins, côté ascenseur et côté carrefour
const AISLE_WEST_X = MINUS1_HUB_BASINS[0].bounds.maxX
const AISLE_EAST_X = MINUS1_HUB_BASINS[1].bounds.minX
const NEAR_STRIP_CENTER_Z = (MINUS1_HUB.minZ + MINUS1_HUB_BASINS[0].bounds.minZ) / 2
export const MINUS1_HUB_PILLARS: PillarSpot[] = [
  { x: AISLE_WEST_X, z: NEAR_STRIP_CENTER_Z },
  { x: AISLE_EAST_X, z: NEAR_STRIP_CENTER_Z },
  { x: AISLE_WEST_X, z: FAR_STRIP_CENTER_Z },
  { x: AISLE_EAST_X, z: FAR_STRIP_CENTER_Z },
]
