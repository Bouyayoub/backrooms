import type { DetectedItem } from './objectDetection'

// Photos de l'appareil, gardées en mémoire (et dans la sauvegarde, voir
// save/).
export type Photo = {
  id: number
  url: string // URL "blob:" pointant vers l'image JPEG en mémoire
  width: number
  height: number
  takenAt: number
  // Les objectifs présents dans la photo. Volontairement invisible pour le
  // joueur : il ne doit pas savoir si une photo comptera avant de la déposer.
  detected: DetectedItem[]
}

type Listener = () => void

// Le tableau n'est jamais modifié sur place mais remplacé par un nouveau :
// useSyncExternalStore compare les références pour savoir si quelque chose
// a changé, une modification en place passerait inaperçue.
let photos: Photo[] = []
let nextId = 1
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribePhotos(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getPhotos() {
  return photos
}

export function addPhoto(data: Pick<Photo, 'url' | 'width' | 'height' | 'detected'>) {
  photos = [...photos, { ...data, id: nextId++, takenAt: Date.now() }]
  notify()
}

// Sauvegarde remise en place
export function restorePhotos(saved: Omit<Photo, 'id'>[]) {
  photos = saved.map((photo) => ({ ...photo, id: nextId++ }))
  notify()
}

// Vide l'appareil et rend les photos à l'appelant, SANS libérer leur mémoire :
// c'est lui qui en devient responsable. Sert au dépôt sur le tableau, où
// certaines photos doivent rester en mémoire (celles affichées sur le
// tableau) et d'autres être détruites.
export function takeAllPhotos() {
  const taken = photos
  photos = []
  notify()
  return taken
}

// À appeler quand le joueur se fait attraper : perd toutes les photos. Les
// URL "blob:" occupent de la mémoire tant qu'elles ne sont pas révoquées,
// d'où le revokeObjectURL.
export function clearPhotos() {
  photos.forEach((photo) => URL.revokeObjectURL(photo.url))
  photos = []
  notify()
}
