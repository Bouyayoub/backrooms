import { broadcastEvent, getConnectionRole, getConnectionStatus, onPeerJoined } from '../network/connection'
import { isRestoringWorld, onSharedEvent } from '../network/sharedEvents'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'
import {
  A2_EMPTY_LEVEL,
  A2_LEVEL_SPEED,
  A2_PURGE_SPEED,
  A2_START_LEVEL,
  A2_SUCTION_LEVEL,
} from './a2Config'

// Salle A2 : niveau de l'eau de la cuve, vannes tenues, aspiration, grille.
//
// Les deux joueurs calculent le niveau chacun de leur côté (même vitesse,
// mêmes vannes tenues, connues par les événements), et l'hôte envoie le
// sien régulièrement : l'autre s'y recale en douceur. C'est aussi l'hôte (ou
// le joueur seul) qui décide de l'aspiration.

// Au-delà, l'autre joueur est considéré comme déconnecté (voir ventState)
const REMOTE_TIMEOUT_MS = 2000
// L'hôte envoie le niveau 4 fois par seconde tant qu'il bouge
const LEVEL_SEND_INTERVAL = 0.25
// Vitesse de recalage sur le niveau de l'hôte
const LEVEL_CORRECTION_SPEED = 4

type Listener = () => void

let level = A2_START_LEVEL
let rate = 0
let localFill = false
let localDrain = false
let remoteFill = false
let remoteDrain = false
let ghostLevel: number | null = null
let purging = false
let grateOpen = false
let hostLevel: number | null = null
let sendTimer = 0
let lastSentLevel = level
const listeners = new Set<Listener>()
const purgeListeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeA2(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Appelé au début de chaque aspiration (son, chez les deux joueurs)
export function onA2Purge(listener: Listener) {
  purgeListeners.add(listener)
  return () => {
    purgeListeners.delete(listener)
  }
}

function isRemoteConnected() {
  return getRemoteState() !== null && getRemoteStateAge() < REMOTE_TIMEOUT_MS
}

// L'hôte, ou le joueur seul, fait foi
function isAuthority() {
  return getConnectionStatus() !== 'connected' || getConnectionRole() !== 'guest'
}

// --- Lecture (chaque image, sans re-render React)
export function getA2Level() {
  return level
}
// > 0 : l'eau monte ; < 0 : elle descend
export function getA2LevelRate() {
  return rate
}
export function isA2Filling() {
  return !purging && (localFill || (remoteFill && isRemoteConnected()))
}
export function isA2Draining() {
  return !purging && (localDrain || (remoteDrain && isRemoteConnected()))
}
export function isA2Purging() {
  return purging
}
export function isA2GrateOpen() {
  return grateOpen
}

// --- Vannes tenues
export function setLocalFill(held: boolean) {
  if (held === localFill) return
  localFill = held
  broadcastEvent('a2-fill', { held })
}
export function setLocalDrain(held: boolean) {
  if (held === localDrain) return
  localDrain = held
  broadcastEvent('a2-drain', { held })
}
onSharedEvent('a2-fill', (payload) => {
  remoteFill = Boolean(payload.held)
})
onSharedEvent('a2-drain', (payload) => {
  remoteDrain = Boolean(payload.held)
})

// --- Aspiration
function startPurge() {
  if (purging) return
  purging = true
  purgeListeners.forEach((listener) => listener())
  notify()
}
onSharedEvent('a2-purge', () => startPurge())

// --- Grille du quai (vanne du fond)
function applyGrateOpen() {
  if (grateOpen) return
  grateOpen = true
  notify()
}
export function openA2Grate() {
  if (grateOpen) return
  applyGrateOpen()
  broadcastEvent('a2-grate-open', {})
}
onSharedEvent('a2-grate-open', () => applyGrateOpen())

// --- Niveau envoyé par l'hôte
onSharedEvent('a2-level', (payload) => {
  if (typeof payload.level === 'number') {
    hostLevel = payload.level
    if (isRestoringWorld()) level = payload.level
  }
  if (typeof payload.purging === 'boolean' && !payload.purging) purging = false
})

onPeerJoined(() => {
  if (grateOpen) broadcastEvent('a2-grate-open', {})
  if (purging) broadcastEvent('a2-purge', {})
  broadcastEvent('a2-level', { level, purging })
  if (localFill) broadcastEvent('a2-fill', { held: true })
  if (localDrain) broadcastEvent('a2-drain', { held: true })
})

// Une fois par image (A2Logic)
export function stepA2(delta: number) {
  const previous = level
  if (ghostLevel !== null) {
    // Debug : niveau imposé
    level = ghostLevel
  } else if (purging) {
    level = Math.max(A2_EMPTY_LEVEL, level - A2_PURGE_SPEED * delta)
    if (level <= A2_EMPTY_LEVEL && isAuthority()) {
      purging = false
      broadcastEvent('a2-level', { level, purging })
      notify()
    }
  } else {
    const direction = (isA2Filling() ? 1 : 0) - (isA2Draining() ? 1 : 0)
    level = Math.min(A2_SUCTION_LEVEL + 0.05, Math.max(A2_EMPTY_LEVEL, level + direction * A2_LEVEL_SPEED * delta))
    if (level >= A2_SUCTION_LEVEL && isAuthority()) {
      startPurge()
      broadcastEvent('a2-purge', {})
    }
  }

  // Invité : recalage en douceur sur le niveau de l'hôte. Entre deux
  // envois, le niveau reçu avance comme le nôtre (même vitesse)
  if (!isAuthority() && hostLevel !== null && ghostLevel === null) {
    hostLevel += level - previous
    level += (hostLevel - level) * Math.min(1, LEVEL_CORRECTION_SPEED * delta)
  }
  rate = delta > 0 ? (level - previous) / delta : 0

  // Hôte : envoi régulier tant que le niveau bouge
  if (isAuthority() && getConnectionStatus() === 'connected') {
    sendTimer += delta
    if (sendTimer >= LEVEL_SEND_INTERVAL) {
      sendTimer = 0
      if (Math.abs(level - lastSentLevel) > 0.002) {
        lastSentLevel = level
        broadcastEvent('a2-level', { level, purging })
      }
    }
  }
}

// --- Debug (touche Digit9 = « ç » en AZERTY, voir PoolRoomA2)
// Grille ouverte et niveau calé dans la fenêtre du quai ; un second appui
// rend la main aux vannes
export function toggleA2Ghost(windowLevel: number) {
  openA2Grate()
  ghostLevel = ghostLevel === null ? windowLevel : null
  if (ghostLevel !== null) purging = false
  return ghostLevel !== null
}
