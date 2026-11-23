import { playElevatorDing } from '../audio/soundManager'
import { broadcastEvent, getConnectionRole, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { DEBUG_ELEVATOR_CODE, getElevatorCode } from './elevatorCode'

// Énigme 10 : l'ascenseur, du niveau 0 (fond du hub) vers les niveaux
// inférieurs, de plus en plus profonds (pour l'instant le niveau -1).
// - Un clavier mural au niveau 0 où l'on entre le code de l'énigme 5
//   (4 caractères) ; le bon code le déverrouille, pour les deux joueurs et
//   définitivement.
// - Ensuite, aller-retour libre : un bouton dans la cabine lance le trajet,
//   à condition que les deux joueurs soient à bord. Un panneau d'appel à
//   chaque niveau fait venir la cabine si elle est à l'autre niveau.
// - Trajet : les portes se ferment (CLOSE_DURATION), puis la cabine "roule"
//   (RIDE_DURATION). À l'arrivée, ceux qui sont à bord passent dans la
//   cabine de l'autre niveau (voir ElevatorLogic) et les portes s'ouvrent.
//
// Pas d'import de zoneConfig ici (zoneConfig importe ce fichier).

// Numéro du niveau, affiché tel quel sur l'afficheur de la porte
export type Floor = 0 | -1
type Phase = 'idle' | 'closing' | 'riding'

export const CLOSE_DURATION = 1.5
export const RIDE_DURATION = 5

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
let cabinFloor: Floor = 0
let phase: Phase = 'idle'
let phaseStart = 0
let destination: Floor = 0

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

export function getCabinFloor() {
  return cabinFloor
}

export function isElevatorMoving() {
  return phase !== 'idle'
}

export function isElevatorRiding() {
  return phase === 'riding'
}

export function getElevatorDestination() {
  return destination
}

// Porte de ce niveau ouverte : cabine arrêtée ici, ascenseur déverrouillé
export function isElevatorDoorOpen(floor: Floor) {
  return unlocked && phase === 'idle' && cabinFloor === floor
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

// --- Trajets --------------------------------------------------------------------

function startTravel(to: Floor, now: number) {
  if (!unlocked || phase !== 'idle' || cabinFloor === to) return
  destination = to
  phase = 'closing'
  phaseStart = now
  notify()
}

// Bouton de la cabine (vers l'autre niveau) ou panneau d'appel d'un
// niveau (vers ce niveau). Les vérifications "qui est à bord" sont faites par
// l'appelant (voir ElevatorCabin).
export function requestElevatorTravel(to: Floor) {
  if (!unlocked || phase !== 'idle' || cabinFloor === to) return
  startTravel(to, performance.now() / 1000)
  broadcastEvent('elevator-travel', { to })
}

onSharedEvent('elevator-travel', (payload) => {
  startTravel(Number(payload.to) as Floor, performance.now() / 1000)
})

// Appelé chaque frame (voir ElevatorLogic). Renvoie le niveau de départ à la
// frame de l'arrivée (pour faire passer les passagers dans l'autre cabine),
// null sinon.
export function updateElevator(now: number): Floor | null {
  if (phase === 'closing' && now - phaseStart >= CLOSE_DURATION) {
    phase = 'riding'
    phaseStart = now
    notify()
    return null
  }
  if (phase === 'riding' && now - phaseStart >= RIDE_DURATION) {
    const from = cabinFloor
    cabinFloor = destination
    phase = 'idle'
    notify()
    return from
  }
  return null
}

// --- Réseau : un joueur qui rejoint reprend l'état de l'hôte ------------------------

onPeerJoined(() => {
  broadcastEvent('elevator-state', { unlocked, cabinFloor })
})

onSharedEvent('elevator-state', (payload) => {
  if (getConnectionRole() === 'host') return
  if (payload.unlocked) unlocked = true
  cabinFloor = Number(payload.cabinFloor) as Floor
  phase = 'idle'
  notify()
})

// Trailer : la cabine attend à ce niveau, portes fermées (le déverrouillage
// les ouvre ensuite, avec le « ding »)
export function trailerPlaceCabin(floor: Floor) {
  cabinFloor = floor
  phase = 'idle'
  unlocked = false
  notify()
}

// --- Debug (touche de debug B, voir ElevatorDoor.tsx) ----------
export function debugUnlockElevator() {
  submitElevatorCode(getElevatorCode())
}
