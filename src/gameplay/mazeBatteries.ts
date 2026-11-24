import { useSyncExternalStore } from 'react'
import { MAZE_CELL, MAZE_COLS, MAZE_ENTRANCE_COL, MAZE_ROWS, MAZE_WALL } from '../scene/zoneConfig'
import { broadcastEvent, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { isPlayerDead, subscribeDeath } from '../death/deathState'
import { seededRandom } from './mirrorState'
import { cellCenter, isOpen, type Direction, type Maze } from './mazeConfig'
import { isCrouchPassage } from './mazePipes'
import { getMaze, subscribeMaze } from './mazeState'

// LES PILES DU LABYRINTHE DU -2.
//
// Placement (calcul pur, depuis la graine : mêmes points pour les deux
// joueurs) : SPOT_COUNT points, choisis par distance À PIED depuis l'entrée
// (parcours des cases ouvertes ; un passage accroupi compte plus long), à
// SPOT_BANDS de la plus longue distance. De préférence au fond d'une
// impasse : on les trouve en explorant. Chaque point : un carton contre le
// mur du fond, avec deux paires de piles dessus (une par joueur).
//
// Règles :
// - chaque joueur ne prend qu'une paire par point (l'autre est pour l'allié) ;
// - une paire prise réapparaît RESPAWN_DELAY secondes plus tard ;
// - à la mort d'un joueur, toutes les piles réapparaissent (et chacun peut
//   de nouveau se servir partout).
// Paire prise / remise à zéro : événements partagés ; le délai est compté
// par chaque joueur à la réception (même ordre de grandeur des deux côtés).

export const SPOT_COUNT = 3
const SPOT_BANDS = [0.3, 0.6, 0.9]
export const RESPAWN_DELAY = 90
const CROUCH_COST = 2 // un passage accroupi « vaut » 2 cases de marche
const SLOTS = 2

export type BatterySpot = {
  id: string
  c: number
  r: number
  // Centre du carton et orientation (yaw : le devant du carton regarde
  // vers l'ouverture de la case)
  x: number
  z: number
  yaw: number
  deadEnd: boolean
}

const DIRS: Record<Direction, [number, number]> = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }
// Yaw dont le devant (+Z local) regarde dans la direction donnée
const YAW_FACING: Record<Direction, number> = { n: 0, s: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }
const OPPOSITE: Record<Direction, Direction> = { n: 's', s: 'n', e: 'w', w: 'e' }
// Carton posé contre le mur du fond de la case (à 6 cm), centré sur sa largeur
export const BOX_DEPTH = 0.36
const BOX_FROM_CENTER = (MAZE_CELL - MAZE_WALL) / 2 - BOX_DEPTH / 2 - 0.06

// Distances à pied (en « cases ») depuis la case d'entrée
export function walkDistances(maze: Maze) {
  const dist = Array.from({ length: MAZE_ROWS }, () => new Array<number>(MAZE_COLS).fill(Infinity))
  dist[0][MAZE_ENTRANCE_COL] = 0
  // Peu de cases : un simple Dijkstra par recherche du minimum suffit
  const done = Array.from({ length: MAZE_ROWS }, () => new Array<boolean>(MAZE_COLS).fill(false))
  for (;;) {
    let best: [number, number] | null = null
    for (let r = 0; r < MAZE_ROWS; r++)
      for (let c = 0; c < MAZE_COLS; c++) if (!done[r][c] && dist[r][c] < Infinity && (!best || dist[r][c] < dist[best[1]][best[0]])) best = [c, r]
    if (!best) break
    const [c, r] = best
    done[r][c] = true
    for (const d of ['n', 's', 'e', 'w'] as const) {
      if (!isOpen(maze, c, r, d)) continue
      const nc = c + DIRS[d][0]
      const nr = r + DIRS[d][1]
      if (nc < 0 || nr < 0 || nc >= MAZE_COLS || nr >= MAZE_ROWS) continue
      const cost = isCrouchPassage(maze, c, r, d) ? CROUCH_COST : 1
      if (dist[r][c] + cost < dist[nr][nc]) dist[nr][nc] = dist[r][c] + cost
    }
  }
  return dist
}

const cache = new WeakMap<Maze, BatterySpot[]>()
export function getBatterySpots(maze: Maze) {
  let spots = cache.get(maze)
  if (!spots) {
    spots = placeSpots(maze)
    cache.set(maze, spots)
  }
  return spots
}

function placeSpots(maze: Maze): BatterySpot[] {
  const random = seededRandom((maze.seed ^ 0x2c1b3c6d) >>> 0)
  const dist = walkDistances(maze)
  let longest = 0
  for (const row of dist) for (const d of row) if (d < Infinity) longest = Math.max(longest, d)
  const used = new Set<string>()
  const spots: BatterySpot[] = []
  SPOT_BANDS.forEach((band, index) => {
    const target = band * longest
    let best: { c: number; r: number; score: number } | null = null
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        if (r === 0 && c === MAZE_ENTRANCE_COL) continue
        if (used.has(`${c},${r}`)) continue
        const open = (['n', 's', 'e', 'w'] as const).filter((d) => isOpen(maze, c, r, d))
        // Il faut un mur où poser le carton
        if (open.length === 4) continue
        // Une impasse vaut mieux qu'une case de passage ; un peu de hasard
        // départage les cases à la même distance
        const score = Math.abs(dist[r][c] - target) + (open.length === 1 ? 0 : 2.5) + random() * 0.5
        if (!best || score < best.score) best = { c, r, score }
      }
    }
    if (!best) return
    const { c, r } = best
    used.add(`${c},${r}`)
    const open = (['n', 's', 'e', 'w'] as const).filter((d) => isOpen(maze, c, r, d))
    const closed = (['n', 's', 'e', 'w'] as const).filter((d) => !isOpen(maze, c, r, d))
    // Mur du fond : en face de l'ouverture (impasse), sinon un mur fermé
    const back = open.length === 1 && closed.includes(OPPOSITE[open[0]]) ? OPPOSITE[open[0]] : closed[Math.floor(random() * closed.length)]
    const center = cellCenter(c, r)
    spots.push({
      id: `spot-${index}`,
      c,
      r,
      x: center.x + DIRS[back][0] * BOX_FROM_CENTER,
      z: center.z + DIRS[back][1] * BOX_FROM_CENTER,
      yaw: YAW_FACING[OPPOSITE[back]],
      deadEnd: open.length === 1,
    })
  })
  return spots
}

// --- État partagé --------------------------------------------------------------------
// Paire prise : `${spotId}:${slot}` → instant (ms) de la prise
const takenAt = new Map<string, number>()
// Paires prises par le joueur local (une au plus par point)
const mine = new Set<string>()

const listeners = new Set<() => void>()
let version = 0
function notify() {
  version++
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function useMazeBatteriesVersion() {
  return useSyncExternalStore(subscribe, () => version)
}

const slotId = (spotId: string, slot: number) => `${spotId}:${slot}`

export function isSlotAvailable(spotId: string, slot: number) {
  return !takenAt.has(slotId(spotId, slot))
}
// Le joueur local a-t-il déjà sa paire de ce point ?
export function hasTakenAt(spotId: string) {
  for (let slot = 0; slot < SLOTS; slot++) if (mine.has(slotId(spotId, slot))) return true
  return false
}
// Paire à prendre pour le joueur local à ce point (null : aucune)
export function slotToTake(spotId: string) {
  if (hasTakenAt(spotId)) return null
  for (let slot = 0; slot < SLOTS; slot++) if (isSlotAvailable(spotId, slot)) return slot
  return null
}

export function takeBatteries(spotId: string) {
  const slot = slotToTake(spotId)
  if (slot === null) return false
  const id = slotId(spotId, slot)
  takenAt.set(id, performance.now())
  mine.add(id)
  broadcastEvent('maze-battery-taken', { id })
  notify()
  return true
}
// `elapsed` : secondes déjà écoulées depuis la prise (joueur qui rejoint)
onSharedEvent('maze-battery-taken', (payload) => {
  takenAt.set(String(payload.id), performance.now() - (Number(payload.elapsed) || 0) * 1000)
  notify()
})
// Un joueur rejoint : les paires déjà prises le sont aussi chez lui (il lui
// reste à ramasser les siennes). Après la graine du labyrinthe (mazeState,
// importé plus haut, s'est abonné avant) : elle remet les piles à zéro.
onPeerJoined(() => {
  const now = performance.now()
  takenAt.forEach((at, id) => broadcastEvent('maze-battery-taken', { id, elapsed: (now - at) / 1000 }))
})

function resetAll() {
  if (takenAt.size === 0 && mine.size === 0) return
  takenAt.clear()
  mine.clear()
  notify()
}

// Mort d'un joueur : tout réapparaît, chez les deux
subscribeDeath(() => {
  if (!isPlayerDead()) return
  resetAll()
  broadcastEvent('maze-batteries-reset', {})
})
onSharedEvent('maze-batteries-reset', resetAll)
// Nouveau labyrinthe (graine de l'hôte) : nouveaux points
subscribeMaze(resetAll)

// Chaque image (MazeBatteries) : réapparition des paires après le délai
export function stepMazeBatteries() {
  const now = performance.now()
  let changed = false
  takenAt.forEach((at, id) => {
    if (now - at < RESPAWN_DELAY * 1000) return
    takenAt.delete(id)
    mine.delete(id)
    changed = true
  })
  if (changed) notify()
}

export function getCurrentBatterySpots() {
  return getBatterySpots(getMaze())
}
