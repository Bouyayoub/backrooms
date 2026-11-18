import { FLOOR_Y, POOL_ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'
import { archAt, MINUS1_SIDE_ARCH, type PillarSpot, type PoolBasinDef } from '../scene/poolConfig'
import type { TileStairsDef } from '../scene/TileStairs'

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

// --- Conduits de ventilation --------------------------------------------------------
// Un conduit métallique de section rectangulaire fait le tour de la salle,
// collé au plafond et aux murs. Sa face tournée vers la salle porte des
// grilles, derrière lesquelles il fait noir. C'est le terrier de l'Entité 66.
export const DUCT_DEPTH = 0.7 // profondeur depuis le mur
export const DUCT_BOTTOM_Y = FLOOR_Y + POOL_ROOM_HEIGHT - 0.68
export const DUCT_TOP_Y = FLOOR_Y + POOL_ROOM_HEIGHT - 0.02
export const DUCT_CENTER_Y = (DUCT_BOTTOM_Y + DUCT_TOP_Y) / 2

// Faces intérieures des murs
export const B1_WALL_FACES = {
  west: B1.minX + HALF_WALL,
  east: B1.maxX - HALF_WALL,
  south: B1.minZ,
  north: B1.maxZ,
}

// Ligne médiane du conduit : un rectangle parcouru dans l'ordre
// sud (minZ, vers +X) → est (vers +Z) → nord (vers -X) → ouest (vers -Z).
// Une position dans le conduit = une abscisse `s` le long de ce circuit.
const PATH_X0 = B1_WALL_FACES.west + DUCT_DEPTH / 2
const PATH_X1 = B1_WALL_FACES.east - DUCT_DEPTH / 2
const PATH_Z0 = B1_WALL_FACES.south + DUCT_DEPTH / 2
const PATH_Z1 = B1_WALL_FACES.north - DUCT_DEPTH / 2
const SIDE_X = PATH_X1 - PATH_X0
const SIDE_Z = PATH_Z1 - PATH_Z0
export const DUCT_LOOP_LENGTH = 2 * (SIDE_X + SIDE_Z)

export function ductPointAt(s: number, out: { x: number; z: number }) {
  let d = ((s % DUCT_LOOP_LENGTH) + DUCT_LOOP_LENGTH) % DUCT_LOOP_LENGTH
  if (d < SIDE_X) {
    out.x = PATH_X0 + d
    out.z = PATH_Z0
    return out
  }
  d -= SIDE_X
  if (d < SIDE_Z) {
    out.x = PATH_X1
    out.z = PATH_Z0 + d
    return out
  }
  d -= SIDE_Z
  if (d < SIDE_X) {
    out.x = PATH_X1 - d
    out.z = PATH_Z1
    return out
  }
  d -= SIDE_X
  out.x = PATH_X0
  out.z = PATH_Z1 - d
  return out
}

// Abscisse du point du circuit le plus proche de (x, z)
export function ductNearestS(x: number, z: number) {
  const cx = Math.min(PATH_X1, Math.max(PATH_X0, x))
  const cz = Math.min(PATH_Z1, Math.max(PATH_Z0, z))
  const candidates = [
    { s: cx - PATH_X0, d: Math.hypot(x - cx, z - PATH_Z0) },
    { s: SIDE_X + (cz - PATH_Z0), d: Math.hypot(x - PATH_X1, z - cz) },
    { s: SIDE_X + SIDE_Z + (PATH_X1 - cx), d: Math.hypot(x - cx, z - PATH_Z1) },
    { s: 2 * SIDE_X + SIDE_Z + (PATH_Z1 - cz), d: Math.hypot(x - PATH_X0, z - cz) },
  ]
  return candidates.reduce((best, c) => (c.d < best.d ? c : best)).s
}

// Écart signé le plus court de `from` à `to` sur la boucle
export function ductDelta(from: number, to: number) {
  let d = (to - from) % DUCT_LOOP_LENGTH
  if (d > DUCT_LOOP_LENGTH / 2) d -= DUCT_LOOP_LENGTH
  if (d < -DUCT_LOOP_LENGTH / 2) d += DUCT_LOOP_LENGTH
  return d
}

// Grilles : 2 par côté, sur la face avant du conduit. `normal` : vers la
// salle. `along` : axe de la face ('x' ou 'z').
export const GRILLE_WIDTH = 0.7
export const GRILLE_HEIGHT = 0.46
export type GrilleDef = {
  index: number
  x: number
  y: number
  z: number
  along: 'x' | 'z'
  normal: { x: number; z: number }
  s: number
}

function buildGrilles(): GrilleDef[] {
  const south = B1_WALL_FACES.south + DUCT_DEPTH
  const north = B1_WALL_FACES.north - DUCT_DEPTH
  const west = B1_WALL_FACES.west + DUCT_DEPTH
  const east = B1_WALL_FACES.east - DUCT_DEPTH
  const spots: Omit<GrilleDef, 'index' | 's' | 'y'>[] = [
    { x: B1.minX + 4.6, z: south, along: 'x', normal: { x: 0, z: 1 } },
    { x: B1.minX + 9.6, z: south, along: 'x', normal: { x: 0, z: 1 } },
    { x: east, z: B1.minZ + 5.2, along: 'z', normal: { x: -1, z: 0 } },
    { x: east, z: B1.minZ + 10.2, along: 'z', normal: { x: -1, z: 0 } },
    { x: B1.minX + 9.2, z: north, along: 'x', normal: { x: 0, z: -1 } },
    { x: B1.minX + 4.4, z: north, along: 'x', normal: { x: 0, z: -1 } },
    { x: west, z: B1.minZ + 11, along: 'z', normal: { x: 1, z: 0 } },
    { x: west, z: B1.minZ + 6.2, along: 'z', normal: { x: 1, z: 0 } },
  ]
  return spots.map((spot, index) => ({ ...spot, index, y: DUCT_CENTER_Y, s: ductNearestS(spot.x, spot.z) }))
}
export const B1_GRILLES = buildGrilles()

// --- Entité 66 ----------------------------------------------------------------------
// L'agitation monte à chaque bruit entendu dans la salle (force × GAIN) et
// redescend d'elle-même. Au-dessus de ALERT, l'Entité file dans le conduit
// vers la grille la plus proche du dernier bruit ; si elle y arrive encore
// très agitée (RATTLE), elle secoue la grille, puis surgit derrière : deux
// yeux et des doigts agrippés aux barreaux. Elle surgit dès que le joueur
// regarde la grille (après RATTLE_MIN de secousse), sinon au bout de
// RATTLE_TIME.
export const ENTITY = {
  GAIN: 0.32,
  DECAY: 0.14,
  ALERT: 0.25,
  RATTLE: 0.6,
  ROAM_SPEED: 0.45,
  HUNT_SPEED: 4.2,
  RETREAT_SPEED: 2.2,
  // Temps passé à secouer une grille, à se montrer, puis à bouder au loin
  RATTLE_MIN: 0.6,
  RATTLE_TIME: 2.2,
  PEEK_TIME: 4.2,
  COOLDOWN: 6,
  // Conditions pour surgir plus tôt : grille à moins de PEEK_DISTANCE et à moins
  // de PEEK_ANGLE (radians) du centre du regard
  PEEK_DISTANCE: 11,
  PEEK_ANGLE: 0.6,
}

// Un bruit compte s'il est fait dans la salle (ou sur ses marches)
export function isInB1(x: number, z: number) {
  return x >= B1.minX - 0.5 && x <= B1.maxX + 0.5 && z >= B1.minZ && z <= B1.maxZ
}

// Touche debug : l'Entité vient se montrer à la grille la plus en face
export const B1_DEBUG_KEY = 'Digit4'
