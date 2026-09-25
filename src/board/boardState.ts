type Listener = () => void

let boardOpen = false
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeBoard(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isBoardOpen() {
  return boardOpen
}

export function openBoard() {
  if (boardOpen) return
  boardOpen = true
  notify()
}

export function closeBoard() {
  if (!boardOpen) return
  boardOpen = false
  notify()
}
