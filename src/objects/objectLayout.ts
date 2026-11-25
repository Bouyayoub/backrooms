import { useSyncExternalStore } from 'react'
import { FLOORS, type Floor } from '../board/objectives'
import { broadcastEvent, getConnectionRole, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { getDeathPhase, subscribeDeath } from '../death/deathState'
import { playerPosition } from '../player/playerState'
import { isOnMinus1, isOnMinus2 } from '../scene/zoneConfig'
import { seededRandom } from '../gameplay/mirrorState'
import { getMaze, subscribeMaze } from '../gameplay/mazeState'
import { objectsOf } from './objectCatalog'
import { getGroundSpots, getWallSpots, type Spot } from './objectSpots'

// QUEL OBJET EST OÙ : les objets d'un étage sont distribués au hasard sur ses
// emplacements, à partir d'une graine par étage (celle de l'hôte, donc les
// mêmes places pour les deux joueurs). À la mort d'un joueur, l'étage où il
// est mort est redistribué, chez les deux : les Backrooms ne sont jamais
// tout à fait les mêmes. Ce qui a déjà été photographié ou déposé reste
// acquis : seule la place des objets change.

const seeds: Record<Floor, number> = { 0: newSeed(), [-1]: newSeed(), [-2]: newSeed() }
// Numéro du tirage de chaque étage : si les deux joueurs meurent en même
// temps, chacun tire ; ils gardent le même (voir la réception)
const rounds: Record<Floor, number> = { 0: 0, [-1]: 0, [-2]: 0 }
let layout = computeLayout()
const listeners = new Set<() => void>()

function newSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}

function shuffled<T>(items: T[], random: () => number) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function computeLayout() {
  const places = new Map<string, Spot>()
  for (const floor of FLOORS) {
    const random = seededRandom(seeds[floor])
    const ground = shuffled(getGroundSpots(floor, getMaze()), random)
    const walls = shuffled(getWallSpots(floor), random)
    for (const object of objectsOf(floor)) {
      const spot = (object.kind.wall ? walls : ground).pop()
      if (spot) places.set(object.id, spot)
    }
  }
  return places
}

function refresh() {
  layout = computeLayout()
  listeners.forEach((listener) => listener())
}

export function subscribeLayout(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function getLayout() {
  return layout
}
export function useLayout() {
  return useSyncExternalStore(subscribeLayout, getLayout)
}

function setSeed(floor: Floor, seed: number, round: number) {
  seeds[floor] = seed
  rounds[floor] = round
  refresh()
}

// Redistribue les objets d'un étage, chez les deux joueurs
export function reshuffleFloor(floor: Floor) {
  const seed = newSeed()
  const round = rounds[floor] + 1
  setSeed(floor, seed, round)
  broadcastEvent('objects-seed', { floor, seed, round })
}

onPeerJoined(() => {
  for (const floor of FLOORS) broadcastEvent('objects-seed', { floor, seed: seeds[floor], round: rounds[floor], initial: true })
})
onSharedEvent('objects-seed', (payload) => {
  // L'état de départ ne vient que de l'hôte ; un nouveau tirage, de celui
  // qui vient de mourir
  if (payload.initial && getConnectionRole() === 'host') return
  const floor = Number(payload.floor) as Floor
  const seed = Number(payload.seed)
  const round = Number(payload.round)
  if (!FLOORS.includes(floor) || !Number.isFinite(seed) || !Number.isFinite(round)) return
  const newer = round > rounds[floor] || (round === rounds[floor] && seed > seeds[floor])
  if (payload.initial || newer) setSeed(floor, seed, round)
})

// Le labyrinthe change (graine de l'hôte) : ses emplacements aussi
subscribeMaze(refresh)

// Mort : pendant l'écran noir
subscribeDeath(() => {
  if (getDeathPhase() !== 'blackout') return
  reshuffleFloor(isOnMinus2(playerPosition.x) ? -2 : isOnMinus1(playerPosition.x) ? -1 : 0)
})
