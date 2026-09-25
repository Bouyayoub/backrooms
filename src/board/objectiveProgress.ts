import { OBJECTIVES } from './objectives'

// Progression du joueur sur chaque objectif : combien d'exemplaires ont été
// déposés sur le tableau, et la photo qui illustre l'objectif.
export type ObjectiveProgress = {
  found: number
  photoUrl: string | null
}

type Listener = () => void

// Comme pour les photos : l'objet est remplacé à chaque changement (jamais
// modifié sur place), pour que useSyncExternalStore détecte la différence.
let progress: Record<string, ObjectiveProgress> = {}
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeProgress(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getProgress() {
  return progress
}

// Enregistre un exemplaire trouvé. Le compteur est plafonné à la quantité
// demandée. La photo affichée est celle du premier exemplaire déposé.
export function recordFound(objectiveId: string, photoUrl: string | null) {
  const objective = OBJECTIVES.find((o) => o.id === objectiveId)
  if (!objective) return

  const current = progress[objectiveId] ?? { found: 0, photoUrl: null }
  progress = {
    ...progress,
    [objectiveId]: {
      found: Math.min(objective.required, current.found + 1),
      photoUrl: current.photoUrl ?? photoUrl,
    },
  }
  notify()
}

export function resetProgress() {
  progress = {}
  notify()
}
