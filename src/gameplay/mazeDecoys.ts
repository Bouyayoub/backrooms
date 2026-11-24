import { MAZE_CELL, MAZE_COLS, MAZE_ENTRANCE_COL, MAZE_ROWS, MAZE_WALL } from '../scene/zoneConfig'
import { seededRandom } from './mirrorState'
import { cellCenter, isOpen, type Direction, type Maze } from './mazeConfig'
import { getBatterySpots, walkDistances } from './mazeBatteries'

// LES LEURRES DU LABYRINTHE DU -2 (calcul pur, depuis la graine : mêmes
// places pour les deux joueurs). Pour l'instant un seul : le nounours
// piégé (voir TeddyDecoy). Au fond d'une impasse, vers le milieu du
// parcours (DECOY_BAND de la plus longue distance à pied), jamais à la case
// d'entrée ni sur un point de piles ; assis contre le mur du fond, face à
// l'ouverture.

const DECOY_BAND = 0.45
// Centre du nounours : à cette distance du mur du fond
const FROM_BACK_WALL = 0.3

export type DecoySpot = { id: string; c: number; r: number; x: number; z: number; yaw: number }

const DIRS: Record<Direction, [number, number]> = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }
const OPPOSITE: Record<Direction, Direction> = { n: 's', s: 'n', e: 'w', w: 'e' }
// Yaw dont le devant (+Z local) regarde dans la direction donnée
const YAW_FACING: Record<Direction, number> = { n: 0, s: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }

const cache = new WeakMap<Maze, DecoySpot[]>()
export function getDecoySpots(maze: Maze) {
  let spots = cache.get(maze)
  if (!spots) {
    spots = placeDecoys(maze)
    cache.set(maze, spots)
  }
  return spots
}

function placeDecoys(maze: Maze): DecoySpot[] {
  const random = seededRandom((maze.seed ^ 0x7f4a7c15) >>> 0)
  const dist = walkDistances(maze)
  let longest = 0
  for (const row of dist) for (const d of row) if (d < Infinity) longest = Math.max(longest, d)
  const taken = new Set(getBatterySpots(maze).map((s) => `${s.c},${s.r}`))
  const target = DECOY_BAND * longest
  let best: { c: number; r: number; score: number } | null = null
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if ((r === 0 && c === MAZE_ENTRANCE_COL) || taken.has(`${c},${r}`)) continue
      const open = (['n', 's', 'e', 'w'] as const).filter((d) => isOpen(maze, c, r, d))
      if (open.length === 4) continue
      const score = Math.abs(dist[r][c] - target) + (open.length === 1 ? 0 : 4) + random() * 0.5
      if (!best || score < best.score) best = { c, r, score }
    }
  }
  if (!best) return []
  const { c, r } = best
  const open = (['n', 's', 'e', 'w'] as const).filter((d) => isOpen(maze, c, r, d))
  const closed = (['n', 's', 'e', 'w'] as const).filter((d) => !isOpen(maze, c, r, d))
  const back = open.length === 1 ? OPPOSITE[open[0]] : closed[Math.floor(random() * closed.length)]
  const center = cellCenter(c, r)
  const offset = (MAZE_CELL - MAZE_WALL) / 2 - FROM_BACK_WALL
  return [
    {
      id: 'teddy',
      c,
      r,
      x: center.x + DIRS[back][0] * offset,
      z: center.z + DIRS[back][1] * offset,
      yaw: YAW_FACING[OPPOSITE[back]],
    },
  ]
}
