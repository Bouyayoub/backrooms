import { takeAllPhotos, type Photo } from '../photo/photoStore'
import type { DetectedItem } from '../photo/objectDetection'
import { getProgress, recordFound } from './objectiveProgress'
import { OBJECTIVES } from './objectives'

// Ce qui est arrivé à une photo déposée : ses exemplaires nouvellement
// validés, et ceux qui l'étaient déjà (doublons).
export type DepositItem = {
  photo: Photo
  validated: DetectedItem[]
  duplicates: DetectedItem[]
}

type Listener = () => void

// Le résultat reste affiché à l'écran jusqu'à ce que le joueur le ferme : les
// photos ne sont détruites qu'à ce moment-là, pour pouvoir les lui montrer.
let result: DepositItem[] | null = null
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeDeposit(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getDepositResult() {
  return result
}

// Vide l'appareil : chaque photo est examinée dans l'ordre où elle a été
// prise, les exemplaires nouveaux sont validés sur le tableau, et le résultat
// est publié pour l'écran qui les montre au joueur.
export function depositPhotos() {
  if (result) return

  const photos = takeAllPhotos()
  if (photos.length === 0) return

  result = photos.map((photo) => {
    const validated: DetectedItem[] = []
    const duplicates: DetectedItem[] = []

    for (const item of photo.detected) {
      if (!OBJECTIVES.some((objective) => objective.id === item.objectiveId)) continue
      if (recordFound(item.objectiveId, item.instanceId, photo.url)) validated.push(item)
      else duplicates.push(item)
    }

    return { photo, validated, duplicates }
  })
  notify()
}

// Ferme l'écran de résultat et détruit les photos devenues inutiles. Seules
// celles qui illustrent un objectif sur le tableau restent en mémoire.
export function closeDepositResult() {
  if (!result) return

  const items = result
  result = null
  notify()

  const keptUrls = new Set(Object.values(getProgress()).map((entry) => entry.photoUrl))
  items.forEach(({ photo }) => {
    if (!keptUrls.has(photo.url)) URL.revokeObjectURL(photo.url)
  })
}
