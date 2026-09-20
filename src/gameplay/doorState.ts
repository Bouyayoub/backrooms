import { playDoorOpen } from '../audio/soundManager'

type Listener = () => void

let open = false
const listeners = new Set<Listener>()

export function isDoorOpen() {
  return open
}

// Ouverture définitive, en un coup (pas de fermeture/réouverture pour
// l'instant) : idempotent, un second appel ne rejoue pas le son.
export function openDoor() {
  if (open) return
  open = true
  playDoorOpen()
  listeners.forEach((listener) => listener())
}

export function subscribeDoor(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
