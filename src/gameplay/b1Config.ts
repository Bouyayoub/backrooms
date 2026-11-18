import { FLOOR_Y, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'
import { archAt, MINUS1_SIDE_ARCH, type PillarSpot, type PoolBasinDef } from '../scene/poolConfig'
import type { TileStairsDef } from '../scene/TileStairs'
import { createVentDuct, grilleOn, type WallFaces } from './ventDuct'

// SALLE B1 du niveau -1 (début de l'aile technique) : la salle des piliers
// inondée. Pas d'énigme : on y apprend que marcher dans l'eau fait du bruit,
// et l'Entité 66, qui vit dans les conduits de ventilation sous le plafond,
// vient voir d'où il vient. Rien n'y est mortel.
//
// En entrant depuis le hub (arche du mur Est, côté salle F), on descend
// deux marches dans 25 cm d'eau ; la sortie vers B2 est une arche du mur
// Ouest, côté ascenseur, à l'opposé : il faut traverser toute l'eau.

export const B1 = getZoneBounds('minus1-b1')
const HALF_WALL = WALL_THICKNESS / 2

// --- Sol inondé ----------------------------------------------------------------------
// Toute la salle est un bassin peu profond, 30 cm sous le sol du hub
export const B1_BOTTOM_Y = FLOOR_Y - 0.3
export const B1_WATER_Y = FLOOR_Y - 0.05

// Les murs Est et Ouest sont percés (arches) donc épais : la paroi du
// bassin suit leur face avancée (voir A1)
export const B1_BASIN: PoolBasinDef = {
  id: 'minus1-b1-basin',
  bounds: { ...B1, minX: B1.minX + HALF_WALL, maxX: B1.maxX - HALF_WALL },
  enterable: true,
  bottomY: B1_BOTTOM_Y,
  waterY: B1_WATER_Y,
  waterStyle: 'murky',
  registerWater: true,
}
export const B1_FLOOR_HOLES: ZoneBounds[] = [B1_BASIN.bounds]

// Arches : celle du hub (déjà percée par le hub, même position en Z) et la
// sortie vers B2, dans le mur Ouest côté ascenseur
const ENTRY_ARCH_Z = (MINUS1_SIDE_ARCH.from + MINUS1_SIDE_ARCH.to) / 2
const EXIT_ARCH_Z = B1.minZ + 2.6
export const B1_EXIT_ARCH = archAt(EXIT_ARCH_Z)

// Deux marches sous chaque arche, un peu plus larges que le passage
const STAIRS_WIDTH = 3.1
const STAIRS_DEPTH = 0.7
export const B1_STAIRS: TileStairsDef[] = [
  {
    id: 'minus1-b1-stairs-entry',
    bounds: {
      minX: B1_BASIN.bounds.maxX - STAIRS_DEPTH,
      maxX: B1_BASIN.bounds.maxX,
      minZ: ENTRY_ARCH_Z - STAIRS_WIDTH / 2,
      maxZ: Math.min(B1.maxZ, ENTRY_ARCH_Z + STAIRS_WIDTH / 2),
    },
    axis: 'x',
    highEnd: 'max',
    topY: FLOOR_Y,
    bottomY: B1_BOTTOM_Y,
    steps: 2,
  },
  {
    id: 'minus1-b1-stairs-exit',
    bounds: {
      minX: B1_BASIN.bounds.minX,
      maxX: B1_BASIN.bounds.minX + STAIRS_DEPTH,
      minZ: Math.max(B1.minZ, EXIT_ARCH_Z - STAIRS_WIDTH / 2),
      maxZ: EXIT_ARCH_Z + STAIRS_WIDTH / 2,
    },
    axis: 'x',
    highEnd: 'min',
    topY: FLOOR_Y,
    bottomY: B1_BOTTOM_Y,
    steps: 2,
  },
]

// --- Piliers ronds : 3 × 3 ----------------------------------------------------------
export const B1_PILLARS: PillarSpot[] = [3.6, 7, 10.4].flatMap((u) =>
  [4.2, 8.2, 12.2].map((v) => ({ x: B1.minX + u, z: B1.minZ + v })),
)

// --- Conduit de ventilation (voir ventDuct) : le terrier de l'Entité 66 ----------
export const B1_WALL_FACES: WallFaces = {
  west: B1.minX + HALF_WALL,
  east: B1.maxX - HALF_WALL,
  south: B1.minZ,
  north: B1.maxZ,
}

// 8 grilles, 2 par côté
export const B1_DUCT = createVentDuct(B1_WALL_FACES, [
  grilleOn(B1_WALL_FACES, 'south', B1.minX + 4.6),
  grilleOn(B1_WALL_FACES, 'south', B1.minX + 9.6),
  grilleOn(B1_WALL_FACES, 'east', B1.minZ + 5.2),
  grilleOn(B1_WALL_FACES, 'east', B1.minZ + 10.2),
  grilleOn(B1_WALL_FACES, 'north', B1.minX + 9.2),
  grilleOn(B1_WALL_FACES, 'north', B1.minX + 4.4),
  grilleOn(B1_WALL_FACES, 'west', B1.minZ + 11),
  grilleOn(B1_WALL_FACES, 'west', B1.minZ + 6.2),
])

// Un bruit compte s'il est fait dans la salle (ou sur ses marches)
export function isInB1(x: number, z: number) {
  return x >= B1.minX - 0.5 && x <= B1.maxX + 0.5 && z >= B1.minZ && z <= B1.maxZ
}
