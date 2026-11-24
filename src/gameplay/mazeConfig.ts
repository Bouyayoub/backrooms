import { MAZE_CELL, MAZE_COLS, MAZE_ENTRANCE_COL, MAZE_ORIGIN, MAZE_ROWS, MAZE_WALL } from '../scene/zoneConfig'
import { seededRandom } from './mirrorState'

// GÉNÉRATION DU LABYRINTHE DU NIVEAU -2 (calcul pur, sans 3D).
//
// Grille de MAZE_COLS × MAZE_ROWS cases (colonne c vers +X, rangée r vers
// +Z, la rangée 0 au Sud, côté couloir d'entrée). Chaque bord de case est
// un mur ou non :
// - h[r][c] : mur horizontal (le long de X) sur la ligne r, au Sud de la
//   case (c, r) ; r va de 0 (mur extérieur Sud) à MAZE_ROWS (mur Nord) ;
// - v[r][c] : mur vertical (le long de Z) sur la ligne c, à l'Ouest de la
//   case (c, r) ; c va de 0 (mur Ouest) à MAZE_COLS (mur Est).
//
// 1. Labyrinthe « parfait » (exploration en profondeur au hasard, depuis
//    l'entrée) : toutes les cases sont reliées, sans boucle, donc tout le
//    rectangle est couvert et accessible.
// 2. On abat ensuite EXTRA_OPENINGS des murs intérieurs restants, au
//    hasard : des boucles apparaissent (on peut contourner, et l'entité a
//    des croisements où passer), moins d'impasses.
// 3. Le mur Sud de la case d'entrée est ouvert sur le couloir.
// Même graine = même labyrinthe (l'hôte envoie la sienne, voir mazeState).

const EXTRA_OPENINGS = 0.15

export type Maze = {
  seed: number
  h: boolean[][]
  v: boolean[][]
}

export type Direction = 'n' | 's' | 'e' | 'w'

export function generateMaze(seed: number): Maze {
  const random = seededRandom(seed)
  const h = Array.from({ length: MAZE_ROWS + 1 }, () => new Array<boolean>(MAZE_COLS).fill(true))
  const v = Array.from({ length: MAZE_ROWS }, () => new Array<boolean>(MAZE_COLS + 1).fill(true))

  // 1. Exploration en profondeur (pile explicite, pas de récursion)
  const visited = Array.from({ length: MAZE_ROWS }, () => new Array<boolean>(MAZE_COLS).fill(false))
  const stack: [number, number][] = [[MAZE_ENTRANCE_COL, 0]]
  visited[0][MAZE_ENTRANCE_COL] = true
  while (stack.length > 0) {
    const [c, r] = stack[stack.length - 1]
    const options: [number, number][] = []
    if (r + 1 < MAZE_ROWS && !visited[r + 1][c]) options.push([c, r + 1])
    if (r - 1 >= 0 && !visited[r - 1][c]) options.push([c, r - 1])
    if (c + 1 < MAZE_COLS && !visited[r][c + 1]) options.push([c + 1, r])
    if (c - 1 >= 0 && !visited[r][c - 1]) options.push([c - 1, r])
    if (options.length === 0) {
      stack.pop()
      continue
    }
    const [nc, nr] = options[Math.floor(random() * options.length)]
    removeWallBetween(h, v, c, r, nc, nr)
    visited[nr][nc] = true
    stack.push([nc, nr])
  }

  // 2. Boucles : quelques murs intérieurs en moins
  const inner: [kind: 'h' | 'v', r: number, c: number][] = []
  for (let r = 1; r < MAZE_ROWS; r++) for (let c = 0; c < MAZE_COLS; c++) if (h[r][c]) inner.push(['h', r, c])
  for (let r = 0; r < MAZE_ROWS; r++) for (let c = 1; c < MAZE_COLS; c++) if (v[r][c]) inner.push(['v', r, c])
  const toRemove = Math.round(inner.length * EXTRA_OPENINGS)
  for (let i = 0; i < toRemove; i++) {
    const index = i + Math.floor(random() * (inner.length - i))
    ;[inner[i], inner[index]] = [inner[index], inner[i]]
    const [kind, r, c] = inner[i]
    if (kind === 'h') h[r][c] = false
    else v[r][c] = false
  }

  // 3. L'entrée, sur le couloir
  h[0][MAZE_ENTRANCE_COL] = false
  return { seed, h, v }
}

function removeWallBetween(h: boolean[][], v: boolean[][], c: number, r: number, nc: number, nr: number) {
  if (nr === r + 1) h[r + 1][c] = false
  else if (nr === r - 1) h[r][c] = false
  else if (nc === c + 1) v[r][c + 1] = false
  else v[r][c] = false
}

// Le passage depuis la case (c, r) vers une direction est-il ouvert ?
// (n = +Z, s = -Z, e = +X, w = -X ; l'entrée compte comme ouverte au Sud)
export function isOpen(maze: Maze, c: number, r: number, direction: Direction) {
  switch (direction) {
    case 'n':
      return !maze.h[r + 1][c]
    case 's':
      return !maze.h[r][c]
    case 'e':
      return !maze.v[r][c + 1]
    case 'w':
      return !maze.v[r][c]
  }
}

export function cellCenter(c: number, r: number) {
  return { x: MAZE_ORIGIN.x + (c + 0.5) * MAZE_CELL, z: MAZE_ORIGIN.z + (r + 0.5) * MAZE_CELL }
}

// Case qui contient le point (null hors de la grille)
export function cellAt(x: number, z: number) {
  const c = Math.floor((x - MAZE_ORIGIN.x) / MAZE_CELL)
  const r = Math.floor((z - MAZE_ORIGIN.z) / MAZE_CELL)
  if (c < 0 || c >= MAZE_COLS || r < 0 || r >= MAZE_ROWS) return null
  return { c, r }
}

// --- Blocs de murs (pour la 3D et les colliders) -------------------------------------
// Rectangle au sol d'un bloc de béton qui monte du sol au plafond
export type WallBox = { minX: number; maxX: number; minZ: number; maxZ: number }

// Découpage choisi pour qu'aucune face de deux blocs ne se superpose dans le
// même sens (sinon elles se disputeraient l'affichage et grésilleraient) :
// - les murs horizontaux d'une même ligne sont fusionnés en un seul bloc
//   par tronçon continu, coins compris ;
// - chaque mur vertical est un bloc ENTRE deux coins ;
// - un coin qui n'est couvert par aucun mur horizontal reçoit un pilier.
export function mazeWallBoxes(maze: Maze): WallBox[] {
  const boxes: WallBox[] = []
  const half = MAZE_WALL / 2
  const lineX = (c: number) => MAZE_ORIGIN.x + c * MAZE_CELL
  const lineZ = (r: number) => MAZE_ORIGIN.z + r * MAZE_CELL

  // Murs horizontaux, par tronçons continus
  for (let r = 0; r <= MAZE_ROWS; r++) {
    let start = -1
    for (let c = 0; c <= MAZE_COLS; c++) {
      const wall = c < MAZE_COLS && maze.h[r][c]
      if (wall && start < 0) start = c
      if (!wall && start >= 0) {
        boxes.push({ minX: lineX(start) - half, maxX: lineX(c) + half, minZ: lineZ(r) - half, maxZ: lineZ(r) + half })
        start = -1
      }
    }
  }
  // Murs verticaux, entre deux coins
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c <= MAZE_COLS; c++) {
      if (!maze.v[r][c]) continue
      boxes.push({ minX: lineX(c) - half, maxX: lineX(c) + half, minZ: lineZ(r) + half, maxZ: lineZ(r + 1) - half })
    }
  }
  // Piliers : coins sans mur horizontal
  for (let r = 0; r <= MAZE_ROWS; r++) {
    for (let c = 0; c <= MAZE_COLS; c++) {
      const coveredByH = (c > 0 && maze.h[r][c - 1]) || (c < MAZE_COLS && maze.h[r][c])
      if (coveredByH) continue
      boxes.push({ minX: lineX(c) - half, maxX: lineX(c) + half, minZ: lineZ(r) - half, maxZ: lineZ(r) + half })
    }
  }
  return boxes
}
