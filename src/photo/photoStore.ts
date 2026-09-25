import type { DetectedItem } from './objectDetection'

// Photos prises pendant la session, gardées en mémoire uniquement (rien
// n'est sauvegardé d'une partie à l'autre).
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

// À appeler quand le joueur se fait attraper, ou quand il dépose ses photos
// sur le tableau : vide l'appareil. Les URL "blob:" occupent de la mémoire
// tant qu'elles ne sont pas révoquées, d'où le revokeObjectURL.
export function clearPhotos() {
  photos.forEach((photo) => URL.revokeObjectURL(photo.url))
  photos = []
  notify()
}
