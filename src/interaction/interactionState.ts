// Registre des objets avec lesquels on peut interagir (tableau, futurs
// leviers, boutons...). Chaque objet s'enregistre ; InteractionSystem
// détermine à chaque frame lequel est "visé", et la touche E ou le bouton
// mobile déclenche celui-là.
export type Interactable = {
  id: string
  x: number
  z: number
  maxDistance: number
  label: string
  onInteract: () => void
}

type Listener = () => void

const interactables = new Map<string, Interactable>()
let focused: Interactable | null = null
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeInteraction(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getFocusedInteractable() {
  return focused
}

// Retourne la fonction de désenregistrement, pratique pour un useEffect.
export function registerInteractable(interactable: Interactable) {
  interactables.set(interactable.id, interactable)
  return () => {
    interactables.delete(interactable.id)
    if (focused?.id === interactable.id) {
      focused = null
      notify()
    }
  }
}

export function forEachInteractable(callback: (interactable: Interactable) => void) {
  interactables.forEach(callback)
}

export function setFocusedInteractable(next: Interactable | null) {
  if (focused === next) return
  focused = next
  notify()
}

export function interact() {
  focused?.onInteract()
}
