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
  // Objet à maintenir (bouton...) : appelé au relâchement de la touche, ou
  // dès que le joueur ne vise plus l'objet (il s'éloigne, se retourne).
  onRelease?: () => void
  // Objet au sol (dalle...) : visé dès que le joueur se tient dans ce
  // rectangle, quelle que soit la direction de son regard (x/z et
  // maxDistance sont alors ignorés).
  area?: { minX: number; maxX: number; minZ: number; maxZ: number }
}

type Listener = () => void

const interactables = new Map<string, Interactable>()
let focused: Interactable | null = null
// Objet sur lequel la touche d'interaction est actuellement enfoncée.
let held: Interactable | null = null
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
    if (held?.id === interactable.id) releaseInteract()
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
  if (held && held !== next) releaseInteract()
  focused = next
  notify()
}

export function interact() {
  if (!focused) return
  focused.onInteract()
  held = focused
}

// Touche d'interaction relâchée (ou objet plus visé, voir plus haut).
export function releaseInteract() {
  const released = held
  held = null
  released?.onRelease?.()
}
