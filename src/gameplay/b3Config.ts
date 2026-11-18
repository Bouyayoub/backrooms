import { FLOOR_Y, POOL_ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds } from '../scene/zoneConfig'
import type { PillarSpot } from '../scene/poolConfig'
import { createVentDuct, grilleOn, type WallFaces } from './ventDuct'

// SALLE B3 du niveau -1 (fin de l'aile technique) : le puits de lumière.
// Pas de coopération imposée : chacun peut tourner n'importe quel miroir.
// Un laser accroché au plafond tire sur un miroir fixe qui renvoie le rayon
// à l'horizontale ;
// il faut orienter 4 miroirs tournants (2 autres sont des leurres) pour
// l'amener jusqu'au capteur (une lampe de sécurité sur un mur). Le
// capteur éclairé rend la passerelle à la salle finale F (isB3Solved).
// Les places de tout cela sont tirées à chaque partie (voir B3_LAYOUTS).
// Sol sec. L'Entité 66 est là (mortelle, comme en B2) : chaque miroir
// grince quand on le tourne.
//
// Le rayon se calcule à plat (u depuis le mur Ouest, v depuis le mur Sud),
// à hauteur de poitrine. Les miroirs tournent par pas de 45° : un rayon
// parallèle aux murs le reste toujours (renvoyé à 90°, ou bloqué).

export const B3 = getZoneBounds('minus1-b3')
const HALF_WALL = WALL_THICKNESS / 2

export function b3At(u: number, v: number) {
  return { x: B3.minX + u, z: B3.minZ + v }
}

// Faces intérieures des murs (le mur Est est percé : épais)
export const B3_WALL_FACES: WallFaces = {
  west: B3.minX,
  east: B3.maxX - HALF_WALL,
  south: B3.minZ,
  north: B3.maxZ,
}

// Hauteur du rayon
export const BEAM_Y = FLOOR_Y + 1.3

// --- Dispositions ----------------------------------------------------------------------
// Le laser (au plafond), son miroir fixe (dessous, incliné), les 4 miroirs
// de la chaîne, les 2 leurres et le capteur changent de place à chaque
// partie : une disposition est tirée au lancement parmi B3_LAYOUTS (et
// gardée après une mort). Chaque disposition est donnée par son tracé : la
// position du miroir fixe et la direction du laser renvoyé, les 4 miroirs
// dans l'ordre (chacun aligné sur le précédent), la direction finale vers le
// mur du capteur, et les leurres (au bout de fausses pistes). Les
// orientations-solutions et la place du capteur en sont déduites.
// Les piliers, eux, sont fixes : les tracés les évitent.
type Dir = 'N' | 'S' | 'E' | 'W'
type LayoutSpec = { source: [number, number]; dir: Dir; chain: [number, number][]; exit: Dir; decoys: [number, number][] }

const LAYOUT_SPECS: LayoutSpec[] = [
  // Laser au nord-est, capteur sur le mur Ouest
  { source: [9.5, 9.5], dir: 'W', chain: [[5.5, 9.5], [5.5, 7], [9, 7], [9, 2.5]], exit: 'W', decoys: [[2.5, 7], [9, 8.4]] },
  // Laser au nord-ouest, capteur sur le mur Ouest (bas)
  { source: [2, 8], dir: 'E', chain: [[6.5, 8], [6.5, 10.5], [10, 10.5], [10, 2]], exit: 'W', decoys: [[6.5, 6], [4, 10.5]] },
  // Laser au nord-est, capteur sur le mur Est (au sud de l'arche)
  { source: [10, 10.8], dir: 'W', chain: [[4.5, 10.8], [4.5, 6.8], [8.5, 6.8], [8.5, 1.5]], exit: 'E', decoys: [[1.5, 6.8], [8.5, 9]] },
  // Laser au sud-ouest, capteur sur le mur Sud
  { source: [1.8, 2], dir: 'N', chain: [[1.8, 7.5], [5.5, 7.5], [5.5, 10.8], [10, 10.8]], exit: 'S', decoys: [[5.5, 5.5], [3.5, 10.8]] },
]

const DIRS: Record<Dir, { x: number; z: number }> = { N: { x: 0, z: 1 }, S: { x: 0, z: -1 }, E: { x: 1, z: 0 }, W: { x: -1, z: 0 } }

// Orientation : 8 positions, k × 45° ; direction de la face réfléchissante
// (normale) = (cos, sin) de l'angle dans le plan (x, z).
export const MIRROR_STEPS = 8
export type MirrorDef = { index: number; x: number; z: number; solution: number | null }
export type SensorWall = 'west' | 'east' | 'south' | 'north'
export type B3Layout = {
  index: number
  source: { x: number; z: number; dir: { x: number; z: number } }
  mirrors: MirrorDef[]
  sensor: { x: number; z: number; wall: SensorWall }
}

// Orientation qui renvoie un rayon venu de `from` vers `to`
function solutionFor(from: { x: number; z: number }, to: { x: number; z: number }) {
  const nx = to.x - from.x
  const nz = to.z - from.z
  const angle = Math.atan2(nz, nx)
  return (((Math.round(angle / (Math.PI / 4)) % MIRROR_STEPS) + MIRROR_STEPS) % MIRROR_STEPS)
}

function buildLayout(spec: LayoutSpec, index: number): B3Layout {
  const points = spec.chain.map(([u, v]) => b3At(u, v))
  const source = b3At(...spec.source)
  let incoming = DIRS[spec.dir]
  const mirrors: MirrorDef[] = points.map((point, i) => {
    const next = points[i + 1]
    const out = next
      ? { x: Math.sign(next.x - point.x), z: Math.sign(next.z - point.z) }
      : DIRS[spec.exit]
    const solution = solutionFor(incoming, out)
    incoming = out
    return { index: i, ...point, solution }
  })
  spec.decoys.forEach(([u, v], i) => mirrors.push({ index: 4 + i, ...b3At(u, v), solution: null }))
  // Capteur : là où le dernier rayon touche le mur
  const last = points[points.length - 1]
  const exit = DIRS[spec.exit]
  const F = B3_WALL_FACES
  const sensor =
    exit.x < 0
      ? { x: F.west, z: last.z, wall: 'west' as const }
      : exit.x > 0
        ? { x: F.east, z: last.z, wall: 'east' as const }
        : exit.z < 0
          ? { x: last.x, z: F.south, wall: 'south' as const }
          : { x: last.x, z: F.north, wall: 'north' as const }
  return { index, source: { ...source, dir: DIRS[spec.dir] }, mirrors, sensor }
}

export const B3_LAYOUTS: B3Layout[] = LAYOUT_SPECS.map(buildLayout)

// Largeur de la glace (le rayon la touche), hauteur du modèle
export const MIRROR_WIDTH = 0.6
export const MIRROR_HEIGHT = 1.7
export const MIRROR_INTERACT_DISTANCE = 1.4
// Durée d'un huitième de tour (animation)
export const MIRROR_TURN_TIME = 0.35
// Le miroir fixe arrête aussi le rayon (rayon de son pied)
export const FIXED_MIRROR_RADIUS = 0.3
// Laser : boîtier accroché au plafond
export const CEILING_Y = FLOOR_Y + POOL_ROOM_HEIGHT

// --- Capteur ---------------------------------------------------------------------
// Lampe de sécurité, son verre à hauteur du rayon ; touché à moins de ce
// rayon de son centre
export const SENSOR_RADIUS = 0.22
// Éclairé sans interruption pendant ce temps : résolu
export const SENSOR_HOLD_TIME = 1

// --- Piliers ------------------------------------------------------------------------
export const B3_PILLARS: PillarSpot[] = [b3At(3.6, 4.4), b3At(7.2, 4.6), b3At(2.6, 10.2)]

// --- Conduit et Entité ------------------------------------------------------------------
export const B3_DUCT = createVentDuct(B3_WALL_FACES, [
  grilleOn(B3_WALL_FACES, 'south', B3.minX + 3.5),
  grilleOn(B3_WALL_FACES, 'south', B3.minX + 8.5),
  grilleOn(B3_WALL_FACES, 'east', B3.minZ + 2.5),
  grilleOn(B3_WALL_FACES, 'east', B3.minZ + 9.5),
  grilleOn(B3_WALL_FACES, 'north', B3.minX + 8.5),
  grilleOn(B3_WALL_FACES, 'north', B3.minX + 3.5),
  grilleOn(B3_WALL_FACES, 'west', B3.minZ + 9.5),
  grilleOn(B3_WALL_FACES, 'west', B3.minZ + 5),
])

export function isInB3(x: number, z: number) {
  return x >= B3.minX && x <= B3.maxX + 0.5 && z >= B3.minZ && z <= B3.maxZ
}
