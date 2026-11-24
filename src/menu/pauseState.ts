// MENU PAUSE (Échap) : ouvert ou non. La partie continue derrière (à deux,
// l'autre joueur joue toujours) : on ne se met en pause qu'à l'abri.

let open = false
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribePause(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isPauseOpen() {
  return open
}

export function openPause() {
  if (open) return
  open = true
  notify()
}

export function closePause() {
  if (!open) return
  open = false
  notify()
}
