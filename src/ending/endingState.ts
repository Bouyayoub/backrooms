import { broadcastEvent } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'

// FIN DU JEU : tous les objets des trois étages sont trouvés. Déclenchée par
// le joueur qui dépose la dernière photo (voir board/deposit), chez les deux.
// On peut rester explorer cette partie, ou rejoindre celle d'un autre joueur
// (voir EndScreen).

let shown = false
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeEnding(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isEndingShown() {
  return shown
}

function show() {
  if (shown) return
  shown = true
  notify()
}

export function finishGame() {
  broadcastEvent('game-complete', {})
  show()
}
onSharedEvent('game-complete', show)

// « Rester dans cette partie »
export function closeEnding() {
  if (!shown) return
  shown = false
  notify()
}
