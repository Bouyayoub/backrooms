import { OBJECTIVES } from './objectives'

// Progression du joueur sur chaque objectif : les exemplaires déjà validés
// sur le tableau, et la photo qui illustre l'objectif. On garde les
// identifiants d'exemplaires (et pas un simple compteur) pour qu'un même
// panneau stop photographié trois fois ne compte que pour un.
export type ObjectiveProgress = {
  instanceIds: string[]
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

export function getFoundCount(objectiveProgress: ObjectiveProgress | undefined) {
  return objectiveProgress?.instanceIds.length ?? 0
}

// Valide un exemplaire. Retourne false s'il est déjà validé, ou si
// l'objectif est déjà complet (rien n'est alors ajouté). La photo affichée
// pour l'objectif est celle du premier exemplaire validé.
export function recordFound(objectiveId: string, instanceId: string, photoUrl: string | null) {
  const objective = OBJECTIVES.find((o) => o.id === objectiveId)
  if (!objective) return false

  const current = progress[objectiveId] ?? { instanceIds: [], photoUrl: null }
  if (current.instanceIds.includes(instanceId) || current.instanceIds.length >= objective.required) {
    return false
  }

  progress = {
    ...progress,
    [objectiveId]: {
      instanceIds: [...current.instanceIds, instanceId],
      photoUrl: current.photoUrl ?? photoUrl,
    },
  }
  notify()
  return true
}

export function resetProgress() {
  Object.values(progress).forEach((entry) => {
    if (entry.photoUrl) URL.revokeObjectURL(entry.photoUrl)
  })
  progress = {}
  notify()
}
