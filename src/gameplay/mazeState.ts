import { useSyncExternalStore } from 'react'
import { broadcastEvent, getConnectionRole, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { generateMaze, type Maze } from './mazeConfig'

// Le labyrinthe de la partie en cours : tiré au hasard au lancement ; en
// multijoueur, la graine de l'hôte fait foi (même principe que le code de
// l'ascenseur) : l'invité reconstruit le même labyrinthe à son arrivée.
// Les deux joueurs sont alors encore au niveau 0, loin du -2 : le
// changement ne se voit pas.

let maze: Maze = generateMaze(Math.floor(Math.random() * 2 ** 31))
const listeners = new Set<() => void>()

function setMaze(seed: number) {
  maze = generateMaze(seed)
  if (import.meta.env.DEV) console.log(`[debug] labyrinthe du -2 : graine ${seed}`)
  listeners.forEach((listener) => listener())
}

// Mode tournage (trailer) : labyrinthe imposé, choisi pour ses plans
export function trailerSetMaze(seed: number) {
  if (maze.seed !== seed) setMaze(seed)
}

export function getMaze() {
  return maze
}

export function subscribeMaze(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useMaze() {
  return useSyncExternalStore(subscribeMaze, getMaze)
}

onPeerJoined(() => {
  broadcastEvent('maze-seed', { seed: maze.seed })
})

onSharedEvent('maze-seed', (payload) => {
  if (getConnectionRole() === 'host') return
  setMaze(Number(payload.seed))
})

// --- Debug : plan vu de dessus, et nouveau labyrinthe ---------------------------
let mapShown = false
export function isMazeMapShown() {
  return mapShown
}
export function toggleMazeMap() {
  mapShown = !mapShown
  listeners.forEach((listener) => listener())
}
export function useMazeMapShown() {
  return useSyncExternalStore(subscribeMaze, isMazeMapShown)
}
if (import.meta.env.DEV) {
  Object.assign(window, {
    // Console (F12) : __newMaze() tire un autre labyrinthe, __newMaze(42) celui de la graine 42
    __newMaze: (seed?: number) => setMaze(seed ?? Math.floor(Math.random() * 2 ** 31)),
  })
}
