import { playDoorOpen } from '../audio/soundManager'
import { broadcastEvent, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'

// Énigme 3 : le conduit.
// - La grille à l'entrée du conduit n'est levée que tant qu'un joueur
//   maintient la manivelle (même principe que le sas : relâchée, elle
//   redescend, voir VentPuzzle). Celui qui la tient ne peut donc pas passer.
// - Celui qui a traversé le conduit (accroupi) abaisse le levier de l'autre
//   côté : la porte s'ouvre pour de bon, et son coéquipier le rejoint.
//
// Pas d'import de zoneConfig ici (même précaution que syncButtonsState).

// Au-delà, l'autre joueur est considéré comme déconnecté (voir
// syncButtonsState) : il ne "tient" plus la manivelle.
const REMOTE_TIMEOUT_MS = 2000

type Listener = () => void

let localWinchHeld = false
let remoteWinchHeld = false
let ghostWinchHeld = false
let doorOpen = false
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeVent(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function isRemoteConnected() {
  return getRemoteState() !== null && getRemoteStateAge() < REMOTE_TIMEOUT_MS
}

// Lu à chaque frame par la grille et la manivelle (pas de re-render React).
export function isGrateRaised() {
  return localWinchHeld || ghostWinchHeld || (remoteWinchHeld && isRemoteConnected())
}

export function setLocalWinchHeld(held: boolean) {
  if (held === localWinchHeld) return
  localWinchHeld = held
  // Emplacement du futur son de grille (levée / retombée).
  broadcastEvent('vent-winch', { held })
}

onSharedEvent('vent-winch', (payload) => {
  remoteWinchHeld = Boolean(payload.held)
})

export function isVentDoorOpen() {
  return doorOpen
}

function applyDoorOpen() {
  if (doorOpen) return
  doorOpen = true
  // Son provisoire, comme pour la porte de l'énigme 2.
  playDoorOpen()
  notify()
}

// Levier abaissé (côté salle B).
export function openVentDoor() {
  if (doorOpen) return
  // Emplacement du futur son de levier.
  applyDoorOpen()
  broadcastEvent('vent-door-open', {})
}

onSharedEvent('vent-door-open', () => applyDoorOpen())

onPeerJoined(() => {
  if (doorOpen) broadcastEvent('vent-door-open', {})
  if (localWinchHeld) broadcastEvent('vent-winch', { held: true })
})

// --- Debug (touche Digit3 = '"' en AZERTY, voir VentPuzzle.tsx) -----------
export function isGhostWinchHeld() {
  return ghostWinchHeld
}

export function setGhostWinchHeld(held: boolean) {
  ghostWinchHeld = held
}
