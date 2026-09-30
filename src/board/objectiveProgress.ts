import { OBJECTIVES } from './objectives'
import { broadcastEvent, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { toTransferableImage } from '../network/blobTransfer'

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

// La partie qui change réellement l'état, commune à un dépôt local et à un
// exemplaire annoncé par l'autre joueur. Retourne false s'il est déjà
// validé, ou si l'objectif est déjà complet (rien n'est alors ajouté). La
// photo affichée pour l'objectif est celle du premier exemplaire validé.
function applyFound(objectiveId: string, instanceId: string, photoUrl: string | null) {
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

// L'URL "blob:" de la photo ne veut rien dire pour l'autre joueur (elle ne
// pointe vers rien en dehors de ce navigateur) : on l'échange contre des
// données autonomes avant de l'envoyer. Fait "en tâche de fond", sans
// bloquer recordFound() ni son retour immédiat.
async function broadcastFound(objectiveId: string, instanceId: string, photoUrl: string | null) {
  const transferablePhoto = photoUrl ? await toTransferableImage(photoUrl).catch(() => null) : null
  broadcastEvent('objective-found', { objectiveId, instanceId, photoUrl: transferablePhoto })
}

// Déclenché localement (dépôt sur le tableau, ou l'outil de debug) : valide
// chez soi, et prévient l'autre joueur.
export function recordFound(objectiveId: string, instanceId: string, photoUrl: string | null) {
  const added = applyFound(objectiveId, instanceId, photoUrl)
  if (added) void broadcastFound(objectiveId, instanceId, photoUrl)
  return added
}

export function resetProgress() {
  Object.values(progress).forEach((entry) => {
    if (entry.photoUrl) URL.revokeObjectURL(entry.photoUrl)
  })
  progress = {}
  notify()
}

// Reçu de l'autre joueur : on applique sans rediffuser, sinon les deux
// joueurs se renverraient l'événement indéfiniment.
onSharedEvent('objective-found', (payload) => {
  const { objectiveId, instanceId, photoUrl } = payload as {
    objectiveId: string
    instanceId: string
    photoUrl: string | null
  }
  applyFound(objectiveId, instanceId, photoUrl)
})

// Un joueur qui rejoint après coup doit retrouver le tableau tel qu'il est
// déjà, pas un tableau vide. On renvoie chaque exemplaire déjà validé — sans
// effet pour ceux qu'il connaît déjà, applyFound() les ignorera simplement.
onPeerJoined(() => {
  Object.entries(progress).forEach(([objectiveId, entry]) => {
    entry.instanceIds.forEach((instanceId, index) => {
      // Un seul exemplaire par objectif porte une photo (voir applyFound) :
      // pas besoin de la reconvertir/renvoyer pour les suivants.
      const photoUrl = index === 0 ? entry.photoUrl : null
      void broadcastFound(objectiveId, instanceId, photoUrl)
    })
  })
})
