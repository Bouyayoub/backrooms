// SOURIS CAPTURÉE PAR LE JEU (PC) : le curseur disparaît et la souris tourne
// directement le regard, sans clic maintenu. Le navigateur n'accepte la
// capture qu'à la suite d'un clic ou d'une touche, et la relâche toujours
// avec Échap (il faut alors attendre ~1 s avant de la reprendre).

// Écran avec une vraie souris (pas un téléphone)
export const HAS_MOUSE = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches

let locked = false
const listeners = new Set<() => void>()

export function subscribePointerLock(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isPointerLocked() {
  return locked
}

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement !== null
  listeners.forEach((listener) => listener())
})

export function lockPointer(element: HTMLElement) {
  if (!HAS_MOUSE || locked) return
  try {
    // Refusée (pas de geste récent, trop tôt après Échap) : sans gravité, un
    // clic sur l'image la redemandera
    void (element.requestPointerLock() as Promise<void> | undefined)?.catch?.(() => {})
  } catch {
    // Idem
  }
}

export function unlockPointer() {
  if (document.pointerLockElement) document.exitPointerLock()
}
