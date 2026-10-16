import { playElevatorDing } from '../audio/soundManager'
import { broadcastEvent, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { DEBUG_ELEVATOR_CODE, getElevatorCode } from './elevatorCode'

// Énigme 10 : l'ascenseur au fond du hub. Étape 1 : un clavier mural où
// l'on entre le code de l'énigme 5 (4 caractères) ; le bon code ouvre la
// porte, pour les deux joueurs et définitivement.
//
// Pas d'import de zoneConfig ici (zoneConfig importe ce fichier).

type Listener = () => void
const listeners = new Set<Listener>()
function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeElevator(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let unlocked = false
let keypadOpen = false

export function isElevatorUnlocked() {
  return unlocked
}

export function isKeypadOpen() {
  return keypadOpen
}

export function openKeypad() {
  if (keypadOpen) return
  keypadOpen = true
  notify()
}

export function closeKeypad() {
  if (!keypadOpen) return
  keypadOpen = false
  notify()
}

function unlock() {
  if (unlocked) return
  unlocked = true
  playElevatorDing()
  notify()
}

// Saisie validée sur le clavier : true si c'est le bon code
export function submitElevatorCode(entry: string) {
  const code = entry.toUpperCase()
  if (code !== getElevatorCode() && code !== DEBUG_ELEVATOR_CODE) return false
  unlock()
  broadcastEvent('elevator-unlocked', {})
  return true
}

onSharedEvent('elevator-unlocked', unlock)

// Un joueur qui rejoint après l'ouverture la reçoit aussi
onPeerJoined(() => {
  if (unlocked) broadcastEvent('elevator-unlocked', {})
})

// --- Debug (touche Digit0 = "à" en AZERTY, voir ElevatorDoor.tsx) ----------
export function debugUnlockElevator() {
  submitElevatorCode(getElevatorCode())
}
