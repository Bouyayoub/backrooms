import { playButtonClick, playDoorOpen } from '../audio/soundManager'
import { broadcastEvent, getConnectionRole, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { seededRandom } from './mirrorState'

// Énigme 5b (code-b-room) : le circuit à reconnecter. Grille de
// GRID_SIZE × GRID_SIZE dalles au sol portant chacune un bout de câble
// (droit, coudé ou en T) ; activer une dalle la fait tourner d'un quart de
// tour. But : relier le boîtier source (bord ouest) au récepteur (bord est),
// qui alimente l'écran de la seconde moitié du code de l'ascenseur. Le
// courant se propage depuis la source à chaque rotation : le câble
// s'allume jusqu'où il est connecté, ce qui guide le joueur.
//
// - Disposition tirée d'une graine : rangées de la source et du récepteur,
//   un chemin sinueux entre les deux, et des dalles leurres ailleurs. Puis
//   chaque dalle est tournée au hasard. N'importe quel branchement qui
//   alimente le récepteur est accepté, pas seulement le chemin tiré.
// - Les rotations s'additionnent (modulo 4) et l'ordre ne compte pas : comme
//   pour le Lights Out, les deux joueurs appliquent les rotations des deux
//   sans arbitrage.
//
// Pas d'import de zoneConfig ici (même précaution que syncButtonsState).

export const GRID_SIZE = 4
export const TILE_COUNT = GRID_SIZE * GRID_SIZE
// Longueur minimale du chemin (en dalles) : le plus court en ferait 4
const MIN_PATH_LENGTH = 8
// Part des dalles du chemin remplacées par un T (une sortie en trop, qui
// brouille la lecture sans empêcher la solution)
const PATH_T_CHANCE = 0.25

// Directions dans la grille : 0 = +X (est), 1 = +Z, 2 = -X (ouest), 3 = -Z.
// Une dalle est décrite par ses sorties (un bit par direction), avant
// rotation. Tourner d'un cran fait passer chaque sortie d de d à d + 1.
export const DIRECTION_STEPS = [
  { dx: 1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: -1, dz: 0 },
  { dx: 0, dz: -1 },
]
const EAST = 0
const WEST = 2
const STRAIGHT = 0b0101
const CORNER = 0b0011
const TEE = 0b0111

// Dalle (gx, gz) : gx de 0 (ouest) à GRID_SIZE - 1 (est), gz le long de +Z
export function tileIndex(gx: number, gz: number) {
  return gz * GRID_SIZE + gx
}
export function tileCoords(index: number) {
  return { gx: index % GRID_SIZE, gz: Math.floor(index / GRID_SIZE) }
}

function rotateMask(mask: number, turns: number) {
  let result = 0
  for (let d = 0; d < 4; d++) {
    if (mask & (1 << d)) result |= 1 << ((d + turns) % 4)
  }
  return result
}

export type CircuitLayout = {
  // Rangée (gz) de la source, à l'ouest de la colonne 0, et du récepteur,
  // à l'est de la dernière colonne
  sourceRow: number
  targetRow: number
  // Sorties de chaque dalle à rotation 0
  masks: number[]
  // Rotations de départ (quarts de tour), et celles du chemin tiré une fois
  // branché (debug)
  startRotations: number[]
  solvedRotations: number[]
  // Dalles du chemin tiré (debug)
  path: number[]
}

function shuffle<T>(items: T[], random: () => number) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// Chemin aléatoire sans croisement de la dalle de départ à celle
// d'arrivée, d'au moins MIN_PATH_LENGTH dalles (recherche en profondeur,
// voisins dans un ordre tiré au hasard ; la grille est petite)
function randomPath(random: () => number, start: number, end: number) {
  const path = [start]
  const visited = new Set(path)
  const explore = (current: number): boolean => {
    if (current === end) return path.length >= MIN_PATH_LENGTH
    const { gx, gz } = tileCoords(current)
    for (const d of shuffle([0, 1, 2, 3], random)) {
      const nx = gx + DIRECTION_STEPS[d].dx
      const nz = gz + DIRECTION_STEPS[d].dz
      if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue
      const next = tileIndex(nx, nz)
      if (visited.has(next)) continue
      visited.add(next)
      path.push(next)
      if (explore(next)) return true
      path.pop()
      visited.delete(next)
    }
    return false
  }
  explore(start)
  return path
}

function directionBetween(from: number, to: number) {
  const a = tileCoords(from)
  const b = tileCoords(to)
  return DIRECTION_STEPS.findIndex((step) => a.gx + step.dx === b.gx && a.gz + step.dz === b.gz)
}

// Rotation (0 à 3) qui donne à une forme de base exactement ces sorties
function rotationFor(base: number, wanted: number) {
  for (let turns = 0; turns < 4; turns++) {
    if (rotateMask(base, turns) === wanted) return turns
  }
  return 0
}

export function generateLayout(seed: number): CircuitLayout {
  const random = seededRandom(seed)
  const sourceRow = Math.floor(random() * GRID_SIZE)
  const targetRow = Math.floor(random() * GRID_SIZE)
  const path = randomPath(random, tileIndex(0, sourceRow), tileIndex(GRID_SIZE - 1, targetRow))

  const masks = Array<number>(TILE_COUNT).fill(0)
  const solvedRotations = Array<number>(TILE_COUNT).fill(0)

  // Dalles du chemin : les deux sorties nécessaires (entrée et sortie du
  // courant), parfois complétées en T
  path.forEach((tile, i) => {
    const inDir = i === 0 ? WEST : directionBetween(tile, path[i - 1])
    const outDir = i === path.length - 1 ? EAST : directionBetween(tile, path[i + 1])
    let wanted = (1 << inDir) | (1 << outDir)
    if (random() < PATH_T_CHANCE) {
      const free = [0, 1, 2, 3].filter((d) => !(wanted & (1 << d)))
      wanted |= 1 << free[Math.floor(random() * free.length)]
    }
    const count = [0, 1, 2, 3].filter((d) => wanted & (1 << d)).length
    const base = count === 3 ? TEE : (inDir + 2) % 4 === outDir ? STRAIGHT : CORNER
    masks[tile] = base
    solvedRotations[tile] = rotationFor(base, wanted)
  })

  // Leurres : formes au hasard
  const decoys = [STRAIGHT, CORNER, CORNER, TEE]
  for (let tile = 0; tile < TILE_COUNT; tile++) {
    if (masks[tile] === 0) masks[tile] = decoys[Math.floor(random() * decoys.length)]
  }

  // Mélange : rotation au hasard de chaque dalle, en s'assurant que le
  // départ n'est pas déjà branché
  const startRotations = solvedRotations.map(() => Math.floor(random() * 4))
  while (computePowered({ sourceRow, targetRow, masks }, startRotations).targetPowered) {
    const tile = path[Math.floor(random() * path.length)]
    startRotations[tile] = (startRotations[tile] + 1) % 4
  }

  return { sourceRow, targetRow, masks, startRotations, solvedRotations, path }
}

// Propagation du courant depuis la source : deux dalles voisines sont
// reliées si chacune a une sortie vers l'autre.
export function computePowered(
  layout: Pick<CircuitLayout, 'sourceRow' | 'targetRow' | 'masks'>,
  rotations: number[],
) {
  const outputs = layout.masks.map((mask, tile) => rotateMask(mask, rotations[tile]))
  const powered = Array<boolean>(TILE_COUNT).fill(false)
  const first = tileIndex(0, layout.sourceRow)
  if (outputs[first] & (1 << WEST)) {
    const queue = [first]
    powered[first] = true
    while (queue.length > 0) {
      const tile = queue.shift()!
      const { gx, gz } = tileCoords(tile)
      for (let d = 0; d < 4; d++) {
        if (!(outputs[tile] & (1 << d))) continue
        const nx = gx + DIRECTION_STEPS[d].dx
        const nz = gz + DIRECTION_STEPS[d].dz
        if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue
        const next = tileIndex(nx, nz)
        if (powered[next] || !(outputs[next] & (1 << ((d + 2) % 4)))) continue
        powered[next] = true
        queue.push(next)
      }
    }
  }
  const last = tileIndex(GRID_SIZE - 1, layout.targetRow)
  return { powered, targetPowered: powered[last] && (outputs[last] & (1 << EAST)) !== 0 }
}

// --- État partagé -------------------------------------------------------------

type Listener = () => void
const listeners = new Set<Listener>()
function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeCircuit(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let seed = Math.floor(Math.random() * 2 ** 31)
let layout = generateLayout(seed)
let rotations = [...layout.startRotations]
let powered = computePowered(layout, rotations).powered
let solved = false

function logSolution() {
  if (!import.meta.env.DEV) return
  const cells = layout.path.map((tile) => {
    const { gx, gz } = tileCoords(tile)
    return `(${gx},${gz})`
  })
  console.log(`[debug] énigme 5b (circuit) : chemin = ${cells.join(' → ')} (x de l'ouest vers l'est, z du sud vers le nord)`)
}
logSolution()

export function getCircuitLayout() {
  return layout
}

export function getTileRotation(index: number) {
  return rotations[index]
}

export function isTilePowered(index: number) {
  return powered[index]
}

export function isCircuitSolved() {
  return solved
}

function markSolved() {
  if (solved) return
  solved = true
  // Son provisoire (voir project-missing-assets : puzzle_solved.wav)
  playDoorOpen()
  notify()
}

function applyRotation(index: number) {
  if (solved) return
  rotations[index] = (rotations[index] + 1) % 4
  const result = computePowered(layout, rotations)
  powered = result.powered
  if (result.targetPowered) {
    markSolved()
    // Même précaution que le Lights Out : la résolution fait foi des deux
    // côtés, une rotation de l'autre joueur arrivée ensuite est ignorée.
    broadcastEvent('circuit-solved', { rotations })
    return
  }
  notify()
}

// Rotation demandée par le joueur local (touche E sur une dalle)
export function rotateTile(index: number) {
  if (solved) return
  playButtonClick()
  applyRotation(index)
  broadcastEvent('circuit-rotate', { index })
}

onSharedEvent('circuit-rotate', (payload) => {
  applyRotation(Number(payload.index))
})

// On reprend aussi les rotations de celui qui a résolu : les deux joueurs
// voient le même circuit branché
function receiveRotations(received: number[]) {
  rotations = received.map(Number)
  powered = computePowered(layout, rotations).powered
}

onSharedEvent('circuit-solved', (payload) => {
  if (solved) return
  receiveRotations(payload.rotations as number[])
  markSolved()
})

// La disposition de l'hôte fait foi : un joueur qui rejoint la régénère à
// partir de la même graine, puis reprend les rotations en cours
onPeerJoined(() => {
  broadcastEvent('circuit-state', { seed, rotations, solved })
})

onSharedEvent('circuit-state', (payload) => {
  if (getConnectionRole() === 'host') return
  seed = Number(payload.seed)
  layout = generateLayout(seed)
  receiveRotations(payload.rotations as number[])
  logSolution()
  if (payload.solved) markSolved()
  else notify()
})

// --- Debug (touche Digit5, voir CircuitPuzzle.tsx) ------------------------------
export function debugSolveCircuit() {
  if (solved) return
  receiveRotations(layout.solvedRotations)
  markSolved()
  broadcastEvent('circuit-solved', { rotations })
}
