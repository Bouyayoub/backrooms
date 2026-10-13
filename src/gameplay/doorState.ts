import { playDoorOpen } from '../audio/soundManager'
// Import de type seulement (effacé à la compilation) : un vrai import de
// doorPuzzleConfig créerait une boucle zoneConfig → doorState →
// doorPuzzleConfig → zoneConfig.
import type { DoorPlateId } from './doorPuzzleConfig'

type Listener = () => void

// Sas à double plaque : la porte reste ouverte tant qu'AU MOINS une plaque
// est pressée, et se referme d'un coup dès qu'elles sont toutes libres.
//
// Pas d'événement réseau : chaque joueur connaît sa propre position et
// celle de l'autre (RemotePlayer), il calcule donc lui-même quelles plaques
// sont pressées et arrive au même état de porte que l'autre.
const heldPlates = new Set<DoorPlateId>()
let open = false
const listeners = new Set<Listener>()

export function isDoorOpen() {
  return open
}

export function isPlateHeld(id: DoorPlateId) {
  return heldPlates.has(id)
}

// Appelé chaque frame par chaque PressurePlate ; ne fait rien (et ne
// re-render rien) tant que l'état de la plaque ne change pas.
export function setPlateHeld(id: DoorPlateId, held: boolean) {
  if (heldPlates.has(id) === held) return
  if (held) heldPlates.add(id)
  else heldPlates.delete(id)

  const nextOpen = heldPlates.size > 0
  if (nextOpen !== open) {
    open = nextOpen
    if (open) playDoorOpen()
    // Fermeture : emplacement du futur son de fermeture (playDoorClose).
  }
  listeners.forEach((listener) => listener())
}

export function subscribeDoor(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// --- Debug (touche Digit1 = "&" en AZERTY, voir PressurePlate.tsx) -------
// Plaque tenue par un joueur fantôme, pour tester le sas en solo.
let ghostPlate: DoorPlateId | null = null

export function getGhostPlate() {
  return ghostPlate
}

export function setGhostPlate(id: DoorPlateId | null) {
  ghostPlate = id
}
