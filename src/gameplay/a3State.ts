import { broadcastEvent, getConnectionRole, getConnectionStatus, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { A3_FLAP_HOLD_MS, A3_SYNC_WINDOW_MS } from './a3Config'

// Salle A3 : les deux clapets à la sortie des tuyaux, et le circuit.
//
// Chaque arrivée sur un clapet est envoyée à l'autre joueur. L'hôte (ou le
// joueur seul) compare les instants d'arrivée tels qu'il les reçoit : si
// les deux clapets sont touchés à moins de A3_SYNC_WINDOW_MS d'écart, le
// circuit est fermé pour de bon. (Le délai du réseau, quelques dizaines de
// millisecondes, décale un peu la fenêtre pour l'invité.)

type Listener = () => void

// Dernière arrivée sur chaque clapet (performance.now), et jusqu'à quand il
// reste enfoncé
const lastHit = [-Infinity, -Infinity]
const pressedUntil = [-Infinity, -Infinity]
let solved = false
let ghostPartner = false
const listeners = new Set<Listener>()
const hitListeners = new Set<(pipe: number) => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeA3(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Appelé à chaque arrivée sur un clapet (son)
export function onA3FlapHit(listener: (pipe: number) => void) {
  hitListeners.add(listener)
  return () => {
    hitListeners.delete(listener)
  }
}

function isAuthority() {
  return getConnectionStatus() !== 'connected' || getConnectionRole() !== 'guest'
}

export function isA3Solved() {
  return solved
}

// Clapet enfoncé (lu chaque image : clapet, branche du circuit)
export function isA3FlapPressed(pipe: number) {
  return solved || performance.now() < pressedUntil[pipe]
}

function applySolved() {
  if (solved) return
  solved = true
  notify()
}

function registerHit(pipe: number) {
  const now = performance.now()
  lastHit[pipe] = now
  pressedUntil[pipe] = now + A3_FLAP_HOLD_MS
  hitListeners.forEach((listener) => listener(pipe))
  if (!solved && isAuthority() && now - lastHit[1 - pipe] <= A3_SYNC_WINDOW_MS) {
    applySolved()
    broadcastEvent('a3-solved', {})
  }
}

// Le joueur local vient de heurter le clapet de son tuyau
export function hitA3Flap(pipe: number) {
  registerHit(pipe)
  broadcastEvent('a3-flap', { pipe })
  // Debug : le fantôme arrive dans l'autre tuyau au même instant
  if (ghostPartner) registerHit(1 - pipe)
}

onSharedEvent('a3-flap', (payload) => {
  const pipe = Number(payload.pipe)
  if (pipe === 0 || pipe === 1) registerHit(pipe)
})
onSharedEvent('a3-solved', () => applySolved())
onPeerJoined(() => {
  if (solved) broadcastEvent('a3-solved', {})
})

// --- Debug (touche A3_GHOST_KEY, voir PoolRoomA3)
export function toggleA3Ghost() {
  ghostPartner = !ghostPartner
  return ghostPartner
}
