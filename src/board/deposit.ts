import { takeAllPhotos, type Photo } from '../photo/photoStore'
import type { DetectedItem } from '../photo/objectDetection'
import { getProgress, isGameComplete, recordFound } from './objectiveProgress'
import { objectivesOf, type Floor } from './objectives'
import { finishGame } from '../ending/endingState'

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
// Ce dépôt a validé le tout dernier objet : la fin du jeu suit l'écran.
// On retient les objectifs qu'il a validés, mis en avant sur le tableau.
let completed: string[] | null = null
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

// Vide l'appareil sur le tableau d'un étage : chaque photo est examinée dans
// l'ordre où elle a été prise, les exemplaires nouveaux DE CET ÉTAGE sont
// validés, et le résultat est publié pour l'écran qui les montre au joueur.
// Une photo d'un objet d'un autre étage ne vaut rien ici : elle est perdue.
export function depositPhotos(floor: Floor) {
  if (result) return

  const photos = takeAllPhotos()
  if (photos.length === 0) return

  const objectives = objectivesOf(floor)
  const wasComplete = isGameComplete()
  result = photos.map((photo) => {
    const validated: DetectedItem[] = []
    const duplicates: DetectedItem[] = []

    for (const item of photo.detected) {
      if (!objectives.some((objective) => objective.id === item.objectiveId)) continue
      if (recordFound(item.objectiveId, item.instanceId, photo.url)) validated.push(item)
      else duplicates.push(item)
    }

    return { photo, validated, duplicates }
  })
  completed = !wasComplete && isGameComplete()
    ? [...new Set(result.flatMap((item) => item.validated.map(({ objectiveId }) => objectiveId)))]
    : null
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

  if (completed) {
    const lastObjectives = completed
    completed = null
    finishGame(lastObjectives)
  }
}
