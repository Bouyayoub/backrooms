import { playDoorOpen } from '../audio/soundManager'
import { broadcastEvent, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'

type Listener = () => void

let open = false
const listeners = new Set<Listener>()

export function isDoorOpen() {
  return open
}

// La partie qui change réellement l'état, commune aux deux façons de
// déclencher l'ouverture (localement, ou parce que l'autre joueur l'a fait).
// Idempotente : un second appel ne rejoue pas le son.
function applyOpen() {
  if (open) return
  open = true
  playDoorOpen()
  listeners.forEach((listener) => listener())
}

// Déclenché localement (plaque de pression sous nos pieds) : on ouvre chez
// soi, et on prévient l'autre joueur.
export function openDoor() {
  if (open) return
  applyOpen()
  broadcastEvent('door-open', {})
}

export function subscribeDoor(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Reçu de l'autre joueur (déclenché par lui) : on applique sans rediffuser,
// sinon les deux joueurs se renverraient l'événement indéfiniment.
onSharedEvent('door-open', () => applyOpen())

// Un joueur qui rejoint après que la porte a déjà été ouverte doit la
// retrouver ouverte, pas attendre qu'elle se déclenche une seconde fois.
onPeerJoined(() => {
  if (open) broadcastEvent('door-open', {})
})
