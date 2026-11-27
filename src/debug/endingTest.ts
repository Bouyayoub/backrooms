import { DEV_MODE } from './devFlag'
import { OBJECTIVES } from '../board/objectives'
import { restoreProgress, type ObjectiveProgress } from '../board/objectiveProgress'
import { restorePhotos } from '../photo/photoStore'

// MODE DEV (TEMPORAIRE, voir devFlag.ts) : TEST DE LA FIN DU JEU. Tous les
// tableaux sont remplis, sauf un objet du -2 dont la photo est déjà dans
// l'appareil. Il faut descendre soi-même jusqu'au tableau du -2 et la
// déposer pour lancer la cinématique de fin. En mode dev, la mort ne vide
// pas l'appareil (voir DeathDirector) : la photo n'est jamais perdue.
//
// Les photos du tableau sont de vraies photos du jeu, prises une fois pour
// toutes (public/images/ending-test/<objectif>.jpg). Rien n'est sauvegardé
// en mode dev.

// L'objet qui reste à déposer
const LAST_OBJECTIVE = 'gas-mask'

// Image de remplacement si une photo manque
function placeholder(name: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 360
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = '#2a2414'
    context.fillRect(0, 0, 480, 360)
    context.fillStyle = '#e8dfa8'
    context.font = '28px monospace'
    context.textAlign = 'center'
    context.fillText(name, 240, 190)
  }
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
}

async function loadPhoto(objectiveId: string, name: string) {
  try {
    const response = await fetch(`/images/ending-test/${objectiveId}.jpg`)
    const type = response.headers.get('content-type') ?? ''
    if (response.ok && type.startsWith('image/')) return URL.createObjectURL(await response.blob())
  } catch {
    // remplacée ci-dessous
  }
  const blob = await placeholder(name)
  return blob ? URL.createObjectURL(blob) : null
}

export async function applyEndingTest() {
  if (!DEV_MODE) return
  const progress: Record<string, ObjectiveProgress> = {}
  let lastPhoto: string | null = null
  await Promise.all(
    OBJECTIVES.map(async (objective) => {
      const url = await loadPhoto(objective.id, objective.name)
      if (objective.id === LAST_OBJECTIVE) {
        lastPhoto = url
        return
      }
      progress[objective.id] = {
        instanceIds: Array.from({ length: objective.required }, (_, i) => `${objective.id}-${i + 1}`),
        photoUrl: url,
      }
    }),
  )
  restoreProgress(progress)
  if (lastPhoto) {
    restorePhotos([
      {
        url: lastPhoto,
        width: 480,
        height: 360,
        takenAt: Date.now(),
        detected: [{ objectiveId: LAST_OBJECTIVE, instanceId: `${LAST_OBJECTIVE}-1` }],
      },
    ])
  }
  console.log(`[dev] fin du jeu : tout est validé sauf « ${LAST_OBJECTIVE} », sa photo est dans l'appareil`)
}
