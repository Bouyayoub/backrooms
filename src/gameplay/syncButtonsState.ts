import { playDoorOpen } from '../audio/soundManager'
import { broadcastEvent, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'

// Énigme 2 : deux boutons éloignés à maintenir EN MÊME TEMPS pendant
// HOLD_DURATION secondes pour ouvrir le passage. Si l'un des deux lâche,
// la progression repart de zéro. Une fois ouvert, le passage le reste.
//
// Pas d'import de syncButtonsConfig ici (positions) : zoneConfig importe ce
// fichier, et la config importe zoneConfig — ce serait une boucle.

// Gauche/droite vu depuis l'entrée de la salle (on regarde vers +X, la
// droite est donc côté +Z).
export type SyncButtonId = 'left' | 'right'

export const HOLD_DURATION = 3

// Au-delà, on considère l'autre joueur comme déconnecté : son bouton ne
// compte plus, sinon un joueur parti "tiendrait" son bouton pour toujours.
const REMOTE_TIMEOUT_MS = 2000

type Listener = () => void

let localHeld: SyncButtonId | null = null
// Contrairement aux plaques (déduites de la position), un bouton maintenu
// ne se voit pas dans la position du joueur : l'autre doit nous l'envoyer.
const remoteHeld = new Set<SyncButtonId>()
let ghostHeld: SyncButtonId | null = null
let progress = 0
let passageOpen = false
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeSyncButtons(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isSyncPassageOpen() {
  return passageOpen
}

export function getSyncProgress() {
  return progress
}

function isRemoteConnected() {
  return getRemoteState() !== null && getRemoteStateAge() < REMOTE_TIMEOUT_MS
}

export function isSyncButtonHeld(id: SyncButtonId) {
  return localHeld === id || ghostHeld === id || (remoteHeld.has(id) && isRemoteConnected())
}

// Appelé par le pupitre au début (E enfoncé) et à la fin (E relâché, ou
// joueur qui s'éloigne) du maintien.
export function setLocalButtonHeld(id: SyncButtonId, held: boolean) {
  if (held === (localHeld === id)) return
  localHeld = held ? id : null
  // Emplacement du futur son de bouton (clic enfoncé / relâché).
  broadcastEvent('sync-button', { id, held })
}

onSharedEvent('sync-button', (payload) => {
  const id = payload.id as SyncButtonId
  if (payload.held) remoteHeld.add(id)
  else remoteHeld.delete(id)
})

function applyOpen() {
  if (passageOpen) return
  passageOpen = true
  progress = 1
  // Son provisoire : à remplacer par un son de porte lourde (voir la liste
  // des sons manquants).
  playDoorOpen()
  notify()
}

// Appelé chaque frame (voir SyncButtonsPuzzle). Les deux joueurs calculent
// chacun la progression ; le premier qui arrive au bout prévient l'autre.
export function updateSyncProgress(delta: number) {
  if (passageOpen) return
  const bothHeld = isSyncButtonHeld('left') && isSyncButtonHeld('right')
  progress = bothHeld ? Math.min(1, progress + delta / HOLD_DURATION) : 0
  if (progress >= 1) {
    applyOpen()
    broadcastEvent('sync-passage-open', {})
  }
}

onSharedEvent('sync-passage-open', () => applyOpen())

// Un joueur qui rejoint en cours de partie retrouve le passage ouvert, et
// voit le bouton que l'on tient peut-être déjà.
onPeerJoined(() => {
  if (passageOpen) broadcastEvent('sync-passage-open', {})
  if (localHeld) broadcastEvent('sync-button', { id: localHeld, held: true })
})

// --- Debug (touche Digit2 = "é" en AZERTY, voir SyncButtonsPuzzle.tsx) ----
export function getGhostButton() {
  return ghostHeld
}

export function setGhostButton(id: SyncButtonId | null) {
  ghostHeld = id
}
