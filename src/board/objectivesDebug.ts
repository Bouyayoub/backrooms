import { getPhotos } from '../photo/photoStore'
import { recordFound, resetProgress } from './objectiveProgress'

// TEMPORAIRE, uniquement en développement : permet de tester l'affichage du
// tableau depuis la console du navigateur (F12) tant que la détection et le
// dépôt des photos n'existent pas.
//
//   objectives.found('teddy-bear')  → marque un exemplaire trouvé, avec la
//                                     dernière photo de l'appareil s'il y en a
//   objectives.reset()              → remet tout à zéro
if (import.meta.env.DEV) {
  const helper = {
    found(objectiveId: string) {
      const photos = getPhotos()
      recordFound(objectiveId, photos.length > 0 ? photos[photos.length - 1].url : null)
    },
    reset: resetProgress,
  }
  ;(window as unknown as { objectives: typeof helper }).objectives = helper
}
