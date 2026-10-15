import { playButtonClick, playDoorOpen } from '../audio/soundManager'
import { broadcastEvent, getConnectionRole, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { seededRandom } from './mirrorState'

// Énigme 5a (salle C) : "Lights Out". Grille de GRID_SIZE × GRID_SIZE dalles
// au sol ; activer une dalle inverse son état et celui de ses voisines en
// croix (haut, bas, gauche, droite). But : toutes les allumer, ce qui révèle
// la première moitié du code de l'ascenseur.
//
// Propriétés utiles :
// - Chaque appui est son propre inverse, et l'ordre des appuis ne compte
//   pas. Les deux joueurs peuvent donc appuyer en même temps : chacun
//   applique les appuis des deux, dans n'importe quel ordre, et obtient la
//   même grille sans arbitrage.
// - Départ = grille entièrement allumée puis quelques appuis distincts tirés
//   au hasard : il a toujours une solution (rejouer ces mêmes appuis).
//   En 3×3, aucun ensemble d'appuis distincts ne revient à la grille
//   allumée : le départ n'est jamais déjà résolu.
//
// Pas d'import de zoneConfig ici (même précaution que syncButtonsState).

export const GRID_SIZE = 3
export const TILE_COUNT = GRID_SIZE * GRID_SIZE
// Nombre d'appuis du mélange : en dessous, la solution se devine trop vite
const MIN_SCRAMBLE = 4
const MAX_SCRAMBLE = 6

type Listener = () => void
const listeners = new Set<Listener>()
function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeLightsOut(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Dalles concernées par un appui : elle-même et ses voisines en croix
function affectedTiles(index: number) {
  const row = Math.floor(index / GRID_SIZE)
  const col = index % GRID_SIZE
  const tiles = [index]
  if (row > 0) tiles.push(index - GRID_SIZE)
  if (row < GRID_SIZE - 1) tiles.push(index + GRID_SIZE)
  if (col > 0) tiles.push(index - 1)
  if (col < GRID_SIZE - 1) tiles.push(index + 1)
  return tiles
}

function toggle(grid: boolean[], index: number) {
  affectedTiles(index).forEach((tile) => {
    grid[tile] = !grid[tile]
  })
}

function generateStart(seed: number) {
  const random = seededRandom(seed)
  const order = Array.from({ length: TILE_COUNT }, (_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const count = MIN_SCRAMBLE + Math.floor(random() * (MAX_SCRAMBLE - MIN_SCRAMBLE + 1))
  const presses = order.slice(0, count)
  const grid = Array<boolean>(TILE_COUNT).fill(true)
  presses.forEach((index) => toggle(grid, index))
  return { grid, presses }
}

const start = generateStart(Math.floor(Math.random() * 2 ** 31))
let grid = start.grid
let solved = false

if (import.meta.env.DEV) {
  console.log(`[debug] énigme 5a (Lights Out) : solution = dalles ${start.presses.map((i) => i + 1).join(', ')} (1 à 9, ligne par ligne)`)
}

export function isTileLit(index: number) {
  return grid[index]
}

export function isLightsOutSolved() {
  return solved
}

function markSolved() {
  if (solved) return
  solved = true
  grid.fill(true)
  // Son provisoire (voir project-missing-assets : puzzle_solved.wav)
  playDoorOpen()
  notify()
}

function applyPress(index: number) {
  if (solved) return
  toggle(grid, index)
  if (grid.every(Boolean)) {
    markSolved()
    // Un appui de l'autre joueur, parti au même moment, pourrait encore
    // arriver et "dérésoudre" sa grille : on lui annonce la résolution, qui
    // fait foi des deux côtés (les appuis reçus ensuite sont ignorés).
    broadcastEvent('lights-out-solved', {})
    return
  }
  notify()
}

// Appui du joueur local (touche E sur une dalle)
export function pressTile(index: number) {
  if (solved) return
  playButtonClick()
  applyPress(index)
  broadcastEvent('lights-out-press', { index })
}

onSharedEvent('lights-out-press', (payload) => {
  applyPress(Number(payload.index))
})

onSharedEvent('lights-out-solved', () => {
  markSolved()
})

// La grille de l'hôte fait foi : un joueur qui rejoint reprend la sienne
onPeerJoined(() => {
  broadcastEvent('lights-out-state', { grid: grid.map(Number), solved })
})

onSharedEvent('lights-out-state', (payload) => {
  if (getConnectionRole() === 'host') return
  const received = payload.grid as number[]
  grid = received.map(Boolean)
  if (payload.solved) markSolved()
  else notify()
})

// --- Debug (touche Digit5 = "(" en AZERTY, voir LightsOutPuzzle.tsx) -------
export function debugSolveLightsOut() {
  if (solved) return
  markSolved()
  broadcastEvent('lights-out-solved', {})
}
