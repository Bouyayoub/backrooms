import { FLOOR_Y, WALL_THICKNESS } from '../scene/dimensions'
import { MAZE_CELL, MAZE_COLS, MAZE_ENTRANCE_COL, MAZE_ROWS, MAZE_WALL, getZoneBounds, type ZoneId } from '../scene/zoneConfig'
import type { Floor } from '../board/objectives'
import { seededRandom } from '../gameplay/mirrorState'
import { cellCenter, isOpen, type Direction, type Maze } from '../gameplay/mazeConfig'
import { getBatterySpots } from '../gameplay/mazeBatteries'
import { getDecoySpots } from '../gameplay/mazeDecoys'

// EMPLACEMENTS DES OBJETS. Aux niveaux 0 et -1 ils sont fixes : sol plat et
// atteignable, près d'un mur, loin des passages, des énigmes et des
// commandes. Il y en a un peu plus que d'objets : certains restent vides. Au
// -2, ils dépendent du labyrinthe de la partie. Aucun dans la salle où
// l'on arrive : 'spawn' au niveau 0, le hub aux autres étages. Quel objet est
// où : objectLayout.

export type Spot = { x: number; y: number; z: number; yaw: number }

// [salle, distance au mur minX, distance au mur minZ, hauteur du sol]
const GROUND: Record<0 | -1, [ZoneId, number, number, number?][]> = {
  0: [
    ['hub', 15.1, 0.7],
    ['hub', 0.7, 15.1],
    ['hub', 15.1, 15.1],
    ['hub', 0.7, 0.9],
    ['hub', 10.7, 7.9],
    ['second-room', 0.7, 7.3],
    ['second-room', 7.1, 0.7],
    ['sync-buttons-room', 0.9, 0.7],
    ['sync-buttons-room', 11.3, 13.1],
    ['sync-buttons-room', 0.9, 11.3],
    ['sync-buttons-room', 11.3, 1.5],
    ['sync-buttons-room', 0.9, 13.1],
    ['vent-room', 0.7, 0.7],
    ['vent-room', 9.1, 11.1],
    ['vent-room', 0.7, 9.3],
    ['vent-room', 9.1, 2.5],
    ['vent-room', 9.1, 0.7],
    ['vent-room', 0.7, 11.1],
    ['vent-exit-room', 0.7, 0.7],
    ['vent-exit-room', 0.9, 9.1],
    ['vent-exit-room', 7.3, 1.7],
    ['neon-end-room', 0.7, 0.7],
    ['neon-end-room', 7.1, 7.1],
    ['neon-end-room', 7.1, 0.7],
    ['code-b-room', 0.9, 0.7],
    ['code-b-room', 1.1, 7.1],
    ['code-b-room', 7.1, 0.7],
  ],
  [-1]: [
    // A1 : palier du fond, puis au fond du bassin
    ['minus1-a1', 12.3, 0.7],
    ['minus1-a1', 8, 15.1, -1.5],
    ['minus1-a1', 0.9, 3.5, -1.5],
    ['minus1-a1', 13.3, 11.7, -1.5],
    ['minus1-a1', 0.9, 0.7, -1.5],
    ['minus1-a1', 13.3, 15.1, -1.5],
    // A2 : cabine, quai, fond de la cuve
    ['minus1-a2', 0.9, 8.1],
    ['minus1-a2', 9.1, 0.7, -0.8],
    ['minus1-a2', 6.9, 8.1, -4],
    // A3 : mezzanine, contrebas
    ['minus1-a3', 9.3, 8.7],
    ['minus1-a3', 2.3, 0.7, -3],
    ['minus1-a3', 5, 1, -3],
    // B1, B2 : salles inondées
    ['minus1-b1', 13.1, 0.7, -0.3],
    ['minus1-b1', 0.7, 15.1, -0.3],
    ['minus1-b1', 12.3, 14.9, -0.3],
    ['minus1-b1', 1.5, 0.7, -0.3],
    ['minus1-b2', 0.7, 0.7, -0.3],
    ['minus1-b2', 13.1, 11.1, -0.3],
    ['minus1-b2', 2.5, 11.1, -0.3],
    ['minus1-b3', 0.7, 0.7],
    ['minus1-b3', 11.3, 10.5],
    ['minus1-b3', 0.9, 11.1],
    // F : quais
    ['minus1-final', 0.7, 19.3],
    ['minus1-final', 19.3, 0.9],
    ['minus1-final', 0.9, 0.9],
    ['minus1-final', 19.1, 19.3],
  ],
}

function groundSpots(floor: 0 | -1): Spot[] {
  return GROUND[floor].map(([zone, u, v, dy = 0]) => {
    const b = getZoneBounds(zone)
    const x = b.minX + u
    const z = b.minZ + v
    // Tourné vers le milieu de la salle
    return { x, y: FLOOR_Y + dy, z, yaw: Math.atan2((b.minX + b.maxX) / 2 - x, (b.minZ + b.maxZ) / 2 - z) }
  })
}

// Sur les murs (tags) : face au +Z, juste devant le mur minZ de la salle. Un
// mur percé (hub) est épais (WALL_THICKNESS), un mur plein est un simple plan
const HUB = getZoneBounds('hub')
const SYNC = getZoneBounds('sync-buttons-room')
const VENT = getZoneBounds('vent-room')
const CODE_B = getZoneBounds('code-b-room')
const VENT_EXIT = getZoneBounds('vent-exit-room')
const WALL_Y = FLOOR_Y + 1.55
const WALL_SPOTS: Spot[] = [
  { x: 5.6, y: WALL_Y, z: HUB.minZ + WALL_THICKNESS / 2 + 0.012, yaw: 0 },
  { x: -5.6, y: WALL_Y, z: HUB.minZ + WALL_THICKNESS / 2 + 0.012, yaw: 0 },
  { x: (CODE_B.minX + CODE_B.maxX) / 2, y: WALL_Y, z: CODE_B.minZ + 0.012, yaw: 0 },
  { x: (VENT_EXIT.minX + VENT_EXIT.maxX) / 2, y: WALL_Y, z: VENT_EXIT.minZ + 0.012, yaw: 0 },
  { x: (SYNC.minX + SYNC.maxX) / 2, y: WALL_Y, z: SYNC.minZ + 0.012, yaw: 0 },
  { x: (VENT.minX + VENT.maxX) / 2, y: WALL_Y, z: VENT.minZ + 0.012, yaw: 0 },
]

// --- Labyrinthe du -2 -----------------------------------------------------------
// D'abord le fond des impasses, puis des cases bien réparties, contre un de
// leurs murs. Jamais l'entrée, un point de piles ni le nounours.
const MAZE_SPOTS = 20
const FROM_WALL = 0.5 // les tuyaux bas longent les murs
const DIRS: Record<Direction, [number, number]> = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }
const OPPOSITE: Record<Direction, Direction> = { n: 's', s: 'n', e: 'w', w: 'e' }
const YAW_FACING: Record<Direction, number> = { n: 0, s: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }

function mazeSpots(maze: Maze): Spot[] {
  const random = seededRandom((maze.seed ^ 0x3d4d51cb) >>> 0)
  const taken = new Set([...getBatterySpots(maze), ...getDecoySpots(maze)].map(({ c, r }) => `${c},${r}`))
  taken.add(`${MAZE_ENTRANCE_COL},0`)
  type Cell = { c: number; r: number; back: Direction; deadEnd: boolean }
  const cells: Cell[] = []
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (taken.has(`${c},${r}`)) continue
      const open = (['n', 's', 'e', 'w'] as const).filter((d) => isOpen(maze, c, r, d))
      const closed = (['n', 's', 'e', 'w'] as const).filter((d) => !isOpen(maze, c, r, d))
      if (closed.length === 0) continue
      const deadEnd = open.length === 1
      cells.push({ c, r, deadEnd, back: deadEnd ? OPPOSITE[open[0]] : closed[Math.floor(random() * closed.length)] })
    }
  }
  const chosen = cells.filter((cell) => cell.deadEnd).slice(0, MAZE_SPOTS)
  const rest = cells.filter((cell) => !cell.deadEnd)
  while (chosen.length < MAZE_SPOTS && rest.length > 0) {
    // La case la plus éloignée de celles déjà prises (un peu de hasard)
    let best = 0
    let bestScore = -1
    rest.forEach((cell, i) => {
      const distance = Math.min(...chosen.map((other) => Math.hypot(other.c - cell.c, other.r - cell.r)), 20)
      const score = distance + random() * 0.6
      if (score > bestScore) {
        bestScore = score
        best = i
      }
    })
    chosen.push(...rest.splice(best, 1))
  }
  const offset = (MAZE_CELL - MAZE_WALL) / 2 - FROM_WALL
  return chosen.map(({ c, r, back }) => {
    const center = cellCenter(c, r)
    return { x: center.x + DIRS[back][0] * offset, y: FLOOR_Y, z: center.z + DIRS[back][1] * offset, yaw: YAW_FACING[OPPOSITE[back]] }
  })
}

const mazeCache = new WeakMap<Maze, Spot[]>()
function getMazeSpots(maze: Maze) {
  let spots = mazeCache.get(maze)
  if (!spots) {
    spots = mazeSpots(maze)
    mazeCache.set(maze, spots)
  }
  return spots
}

const FIXED: Record<0 | -1, Spot[]> = { 0: groundSpots(0), [-1]: groundSpots(-1) }

export function getGroundSpots(floor: Floor, maze: Maze) {
  return floor === -2 ? getMazeSpots(maze) : FIXED[floor]
}
export function getWallSpots(floor: Floor) {
  return floor === 0 ? WALL_SPOTS : []
}
