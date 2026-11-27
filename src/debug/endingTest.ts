import { DEBUG_START_NAME } from './debugStart'
import { OBJECTIVES } from '../board/objectives'
import { restoreProgress, type ObjectiveProgress } from '../board/objectiveProgress'
import { restorePhotos } from '../photo/photoStore'

// TEST DE LA FIN DU JEU (développement, ?start=ending) : le joueur démarre
// devant le tableau du -2 avec tous les tableaux remplis, sauf un objet du
// -2 dont la photo est déjà dans l'appareil. Il suffit de consulter le
// tableau et de déposer ses photos pour lancer la cinématique de fin.
//
// Les photos du tableau sont de vraies photos du jeu, prises une fois pour
// toutes (public/images/ending-test/<objectif>.jpg). Rien n'est sauvegardé :
// un départ de debug n'écrit jamais la sauvegarde.

export const ENDING_TEST = DEBUG_START_NAME === 'ending'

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
  if (!ENDING_TEST) return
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
  console.log(`[debug] fin du jeu : tout est validé sauf « ${LAST_OBJECTIVE} », sa photo est dans l'appareil`)
}
