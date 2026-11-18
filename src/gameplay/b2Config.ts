import { FLOOR_Y, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'
import { archAt } from '../scene/poolConfig'
import type { TileStairsDef } from '../scene/TileStairs'
import { createVentDuct, grilleOn, type WallFaces } from './ventDuct'

// SALLE B2 du niveau -1 (aile technique) : la salle des pressions.
// Énigme à deux :
// - le joueur A, sur une estrade sèche, tourne 3 vannes : chacune envoie
//   une poussée de courant de quelques secondes dans SA portion du canal
//   (couleur et numéro communs), avec un coup de bélier très bruyant ;
// - le joueur B, dans l'eau, tient les leviers des portes-écluses aux deux
//   embranchements pour que le flotteur prenne la bonne branche (sinon : un
//   cul-de-sac dont la grille l'aspire et le renvoie au départ) ;
// - arrivé au bassin, le flotteur s'ouvre : on prend le fusible, on le
//   branche dans le coffret près de la sortie, la grille de sortie se lève.
// L'Entité 66 vit dans le conduit, comme en B1, mais ici elle peut tuer :
// pendant qu'elle fixe la salle depuis une grille, un bruit fort tout près
// d'elle la fait sortir (voir entity66State).
//
// Repère du plan : u depuis le mur Ouest (minX), v depuis le mur Sud
// (minZ). On entre par l'arche Est (côté sud, depuis B1) ; la sortie est
// l'arche Ouest, côté nord : il faut traverser la salle en diagonale.

export const B2 = getZoneBounds('minus1-b2')
const HALF_WALL = WALL_THICKNESS / 2

export function b2At(u: number, v: number) {
  return { x: B2.minX + u, z: B2.minZ + v }
}
function rectUV(u0: number, u1: number, v0: number, v1: number): ZoneBounds {
  return { minX: B2.minX + u0, maxX: B2.minX + u1, minZ: B2.minZ + v0, maxZ: B2.minZ + v1 }
}

// --- Hauteurs -----------------------------------------------------------------------
// Sol inondé (comme B1), canal profond (on y nage), estrade sèche
export const B2_SHALLOW_Y = FLOOR_Y - 0.3
export const B2_WATER_Y = FLOOR_Y - 0.05
export const B2_CANAL_Y = FLOOR_Y - 1.5
export const B2_PLATFORM_Y = FLOOR_Y + 0.1

// Faces intérieures des murs (Est et Ouest percés d'arches : épais)
export const B2_WALL_FACES: WallFaces = {
  west: B2.minX + HALF_WALL,
  east: B2.maxX - HALF_WALL,
  south: B2.minZ,
  north: B2.maxZ,
}
// Tout le sol de la salle est creusé (RoomShell floorHoles)
export const B2_BASIN: ZoneBounds = { minX: B2_WALL_FACES.west, maxX: B2_WALL_FACES.east, minZ: B2.minZ, maxZ: B2.maxZ }

// --- Arches -----------------------------------------------------------------------------
// Entrée : la sortie de B1 (même Z) ; sortie : mur Ouest, côté nord
const ENTRY_V = 2.6
const EXIT_V = 9.4
export const B2_ENTRY_ARCH = archAt(B2.minZ + ENTRY_V)
export const B2_EXIT_ARCH = archAt(B2.minZ + EXIT_V)

// --- Canal --------------------------------------------------------------------------
// Large d'1 m. Un U : il part du mur nord (côté est), descend jusqu'au 1er
// embranchement (J1), file vers l'ouest le long de l'estrade jusqu'au 2e
// (J2), puis remonte au nord jusqu'au bassin d'arrivée, près de la sortie.
// À chaque embranchement, la branche tout droit est un cul-de-sac.
export const B2_CANAL_RECTS: ZoneBounds[] = [
  // P1 + J1 + cul-de-sac D1 (vers le sud)
  rectUV(10, 11, 3.4, 11.2),
  // P2 + J2 + cul-de-sac D2 (vers l'ouest)
  rectUV(1, 10, 5.5, 6.5),
  // P3
  rectUV(3, 4, 6.5, 9),
  // Bassin d'arrivée
  rectUV(2.6, 4.4, 9, 10.8),
]

// Tronçons parcourus par le flotteur (ligne médiane), et la vanne qui y
// pousse le courant. Les culs-de-sac aspirent toujours un peu.
export type CanalEdgeId = 'p1' | 'd1' | 'p2' | 'd2' | 'p3'
export type CanalEdge = { id: CanalEdgeId; from: { x: number; z: number }; to: { x: number; z: number }; valve: number; deadEnd: boolean }
export const B2_EDGES: Record<CanalEdgeId, CanalEdge> = {
  p1: { id: 'p1', from: b2At(10.5, 10.7), to: b2At(10.5, 6), valve: 0, deadEnd: false },
  d1: { id: 'd1', from: b2At(10.5, 6), to: b2At(10.5, 3.85), valve: 0, deadEnd: true },
  p2: { id: 'p2', from: b2At(10.5, 6), to: b2At(3.5, 6), valve: 1, deadEnd: false },
  d2: { id: 'd2', from: b2At(3.5, 6), to: b2At(1.45, 6), valve: 1, deadEnd: true },
  p3: { id: 'p3', from: b2At(3.5, 6), to: b2At(3.5, 9.9), valve: 2, deadEnd: false },
}
export function edgeLength(edge: CanalEdge) {
  return Math.hypot(edge.to.x - edge.from.x, edge.to.z - edge.from.z)
}

// Courant : vitesse du flotteur poussé par une vanne, accélération et
// freinage (il glisse encore un peu après la fin de la poussée), aspiration
// des culs-de-sac
export const FLOW_SPEED = 0.9
export const FLOW_ACCEL = 1.2
export const FLOW_DECEL = 0.5
export const DEAD_END_PULL = 0.35
// Durée d'une poussée (un coup de vanne)
export const VALVE_PULSE = 6
// Aspiré par une grille : il ressort à la source au bout de ce temps
export const FLOAT_RETURN_TIME = 3.5

// --- Portes-écluses ---------------------------------------------------------------
// Une plaque d'acier qui pivote autour d'un coin de l'embranchement. Au
// repos, elle ferme la bonne branche (le courant file au cul-de-sac) ;
// levier tenu, elle pivote de 90° et ferme le cul-de-sac.
// Angles : direction de la plaque depuis son pivot, dans le plan (x, z).
export type SluiceDef = {
  index: number
  pivot: { x: number; z: number }
  restAngle: number
  heldAngle: number
  // Levier (poteau) au bord du canal ; yaw : sa face avant (+Z local) vers
  // le joueur qui le tient
  lever: { x: number; z: number; yaw: number }
}
export const B2_SLUICES: SluiceDef[] = [
  // J1 : ferme l'ouest (P2) au repos, le sud (D1) levier tenu
  { index: 0, pivot: b2At(10, 5.5), restAngle: Math.PI / 2, heldAngle: 0, lever: { ...b2At(11.55, 5.2), yaw: Math.PI / 2 } },
  // J2 : ferme le nord (P3) au repos, l'ouest (D2) levier tenu
  { index: 1, pivot: b2At(3, 6.5), restAngle: 0, heldAngle: -Math.PI / 2, lever: { ...b2At(3.3, 4.95), yaw: Math.PI } },
]
// Vitesse de pivot (rad/s)
export const SLUICE_SPEED = 2.2
export const SLUICE_LENGTH = 1
// Plaque considérée en place au-delà de cette fraction de la rotation
export const SLUICE_SWITCH = 0.5
export const LEVER_INTERACT_DISTANCE = 1.3

// --- Estrade et vannes ------------------------------------------------------------
// Estrade sèche contre le mur sud, face au canal ; 2 marches côté nord
export const B2_PLATFORM = rectUV(4.8, 9.2, 0, 3.4)
export const B2_STAIRS: TileStairsDef[] = [
  {
    id: 'minus1-b2-platform-stairs',
    bounds: rectUV(6.2, 7.8, 3.4, 4.1),
    axis: 'z',
    highEnd: 'min',
    topY: B2_PLATFORM_Y,
    bottomY: B2_SHALLOW_Y,
    steps: 2,
  },
  // Entrée (arche Est) : deux marches vers le sol inondé
  {
    id: 'minus1-b2-stairs-entry',
    bounds: { minX: B2_BASIN.maxX - 0.7, maxX: B2_BASIN.maxX, minZ: B2.minZ + ENTRY_V - 1.55, maxZ: B2.minZ + ENTRY_V + 1.55 },
    axis: 'x',
    highEnd: 'max',
    topY: FLOOR_Y,
    bottomY: B2_SHALLOW_Y,
    steps: 2,
  },
  // Sortie (arche Ouest)
  {
    id: 'minus1-b2-stairs-exit',
    bounds: { minX: B2_BASIN.minX, maxX: B2_BASIN.minX + 0.7, minZ: B2.minZ + EXIT_V - 1.55, maxZ: B2.minZ + EXIT_V + 1.55 },
    axis: 'x',
    highEnd: 'min',
    topY: FLOOR_Y,
    bottomY: B2_SHALLOW_Y,
    steps: 2,
  },
]

// Vannes : une rangée face au canal. Couleur et numéro communs avec
// l'arrivée d'eau de leur portion.
export const B2_VALVE_COLORS = ['#b8322a', '#d9a21b', '#2f6db3']
export const B2_VALVES = [5.6, 7, 8.4].map((u, index) => ({ index, ...b2At(u, 2.75) }))
export const VALVE_HEIGHT = 1.05
export const VALVE_INTERACT_DISTANCE = 1.1

// Arrivées d'eau : une colonne de tuyau au bord du canal, au début de
// chaque portion, qui crache tant que sa vanne pousse. `out` : vers le canal.
export const B2_INLETS = [
  { index: 0, ...b2At(10.5, 11.75), out: { x: 0, z: -1 } },
  { index: 1, ...b2At(9.4, 6.95), out: { x: 0, z: -1 } },
  { index: 2, ...b2At(4.45, 7.1), out: { x: -1, z: 0 } },
]

// --- Fusible et sortie --------------------------------------------------------------
// Coffret mural au nord de l'arche de sortie, sur le mur Ouest
export const B2_FUSE_BOX = { ...b2At(0, 11.35), x: B2_WALL_FACES.west, y: FLOOR_Y + 1.05 }
export const FUSE_INTERACT_DISTANCE = 1.3
// Prendre le fusible : depuis le bord du bassin d'arrivée
export const FLOAT_TAKE_DISTANCE = 1.5

// --- Conduit et Entité --------------------------------------------------------------
export const B2_DUCT = createVentDuct(B2_WALL_FACES, [
  grilleOn(B2_WALL_FACES, 'south', B2.minX + 4.6),
  grilleOn(B2_WALL_FACES, 'south', B2.minX + 9.4),
  grilleOn(B2_WALL_FACES, 'east', B2.minZ + 6),
  grilleOn(B2_WALL_FACES, 'east', B2.minZ + 10),
  grilleOn(B2_WALL_FACES, 'north', B2.minX + 9.5),
  grilleOn(B2_WALL_FACES, 'north', B2.minX + 4.2),
  grilleOn(B2_WALL_FACES, 'west', B2.minZ + 10),
  grilleOn(B2_WALL_FACES, 'west', B2.minZ + 4.5),
])

// Un bruit compte s'il est fait dans la salle (ou sur ses marches)
export function isInB2(x: number, z: number) {
  return x >= B2.minX - 0.5 && x <= B2.maxX + 0.5 && z >= B2.minZ && z <= B2.maxZ
}
