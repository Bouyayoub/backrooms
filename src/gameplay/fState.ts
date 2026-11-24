import { broadcastEvent, getConnectionRole, getConnectionStatus, onPeerJoined } from '../network/connection'
import { isRestoringWorld, onSharedEvent } from '../network/sharedEvents'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'
import { isA3Solved } from './a3State'
import { isB3Solved } from './b3State'
import { F_LEVEL_SPEED, F_START_LEVEL, F_THRESHOLD_LEVEL } from './fConfig'

// Salle F : niveau de l'eau, pompe tenue, hélice coupée.
//
// Comme en A2 : chacun calcule le niveau de son côté (même vitesse, pompe
// tenue connue par les événements) et l'hôte envoie le sien régulièrement ;
// l'invité s'y recale. L'eau ne bouge que tant qu'on tient la pompe, ne
// remonte jamais, et s'arrête au seuil. Tout est conservé à la mort.

const REMOTE_TIMEOUT_MS = 2000
const LEVEL_SEND_INTERVAL = 0.25
const LEVEL_CORRECTION_SPEED = 4

type Listener = () => void

let level = F_START_LEVEL
let localDrain = false
let remoteDrain = false
let propellerOff = false
let hostLevel: number | null = null
let sendTimer = 0
let lastSentLevel = level
// Debug : les deux branches comptent comme réussies
let debugBranches = false
let solvedNotified = false
const listeners = new Set<Listener>()
const solvedListeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeF(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Une fois, quand la salle est validée (hélice coupée et eau au seuil)
export function onFSolved(listener: Listener) {
  solvedListeners.add(listener)
  return () => {
    solvedListeners.delete(listener)
  }
}

function isRemoteConnected() {
  return getRemoteState() !== null && getRemoteStateAge() < REMOTE_TIMEOUT_MS
}

function isAuthority() {
  return getConnectionStatus() !== 'connected' || getConnectionRole() !== 'guest'
}

// --- Lecture
export function getFLevel() {
  return level
}
// La pompe a du courant : le générateur de A3 est reparti
export function isFPumpPowered() {
  return debugBranches || isA3Solved()
}
// La passerelle est déployée : le capteur de B3 est éclairé
export function isFBridgeDeployed() {
  return debugBranches || isB3Solved()
}
export function isFDraining() {
  if (!isFPumpPowered() || level <= F_THRESHOLD_LEVEL) return false
  return localDrain || (remoteDrain && isRemoteConnected())
}
export function isFLocalDraining() {
  return localDrain && isFDraining()
}
export function isFPropellerOff() {
  return propellerOff
}
export function isFAtThreshold() {
  return level <= F_THRESHOLD_LEVEL + 0.02
}
// Salle validée : la sortie est libre
export function isFSolved() {
  return propellerOff && isFAtThreshold()
}

// --- Pompe tenue
export function setLocalFDrain(held: boolean) {
  if (held === localDrain) return
  localDrain = held
  broadcastEvent('f-drain', { held })
  notify()
}
onSharedEvent('f-drain', (payload) => {
  remoteDrain = Boolean(payload.held)
  notify()
})

// --- Hélice
function applyPropellerOff() {
  if (propellerOff) return
  propellerOff = true
  notify()
}
export function cutFPropeller() {
  if (propellerOff) return
  applyPropellerOff()
  broadcastEvent('f-propeller-off', {})
}
onSharedEvent('f-propeller-off', () => applyPropellerOff())

// --- Niveau envoyé par l'hôte
onSharedEvent('f-level', (payload) => {
  if (typeof payload.level !== 'number') return
  hostLevel = payload.level
  if (isRestoringWorld()) level = payload.level
})

onPeerJoined(() => {
  if (propellerOff) broadcastEvent('f-propeller-off', {})
  broadcastEvent('f-level', { level })
  if (localDrain) broadcastEvent('f-drain', { held: true })
})

// Une fois par image (FLogic)
export function stepF(delta: number) {
  const previous = level
  if (isFDraining()) level = Math.max(F_THRESHOLD_LEVEL, level - F_LEVEL_SPEED * delta)

  if (!isAuthority() && hostLevel !== null) {
    hostLevel += level - previous
    level += (hostLevel - level) * Math.min(1, LEVEL_CORRECTION_SPEED * delta)
    // Jamais plus haut qu'avant : l'eau ne remonte pas
    level = Math.min(level, previous)
  }

  if (isAuthority() && getConnectionStatus() === 'connected') {
    sendTimer += delta
    if (sendTimer >= LEVEL_SEND_INTERVAL) {
      sendTimer = 0
      if (Math.abs(level - lastSentLevel) > 0.002) {
        lastSentLevel = level
        broadcastEvent('f-level', { level })
      }
    }
  }

  // Seuil atteint : la pompe s'arrête d'elle-même
  if (previous > F_THRESHOLD_LEVEL + 0.02 && isFAtThreshold()) notify()

  if (!solvedNotified && isFSolved()) {
    solvedNotified = true
    solvedListeners.forEach((listener) => listener())
  }
}

// Trailer : niveau imposé (le bassin qui se vide en accéléré)
export function trailerSetFLevel(value: number) {
  level = value
  hostLevel = null
}

// --- Debug (touches de la salle, voir PoolRoomF)
export function toggleFDebugBranches() {
  debugBranches = !debugBranches
  notify()
  return debugBranches
}
export function debugSolveF() {
  debugBranches = true
  level = F_THRESHOLD_LEVEL
  hostLevel = null
  cutFPropeller()
  broadcastEvent('f-level', { level })
  notify()
}
