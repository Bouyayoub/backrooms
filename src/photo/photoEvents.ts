import type { DetectedItem } from './objectDetection'

// « Une photo vient d'être prise », avec les objets qu'elle contient (voir
// PhotoCapture) : pour les objets qui réagissent à la photo (le nounours
// piégé du labyrinthe du -2).

type Listener = (detected: DetectedItem[]) => void
const listeners = new Set<Listener>()

export function onPhotoTaken(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function emitPhotoTaken(detected: DetectedItem[]) {
  listeners.forEach((listener) => listener(detected))
}
