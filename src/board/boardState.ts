import type { Floor } from './objectives'

type Listener = () => void

// Étage du tableau ouvert (null : aucun)
let boardFloor: Floor | null = null
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeBoard(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isBoardOpen() {
  return boardFloor !== null
}

export function getBoardFloor() {
  return boardFloor
}

export function openBoard(floor: Floor) {
  if (boardFloor !== null) return
  boardFloor = floor
  notify()
}

export function closeBoard() {
  if (boardFloor === null) return
  boardFloor = null
  notify()
}
