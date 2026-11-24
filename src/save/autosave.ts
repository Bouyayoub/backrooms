import { useEffect } from 'react'
import { getLoadingSnapshot } from '../loading/loadingState'
import { subscribeProgress } from '../board/objectiveProgress'
import { canSave, saveGame } from './saveGame'
import { updateSafeSpot } from './safeSpot'

// SAUVEGARDE AUTOMATIQUE : toutes les SAVE_INTERVAL, à chaque objet validé au
// tableau, et quand la page passe en arrière-plan ou se ferme.

const SPOT_INTERVAL_MS = 1000
const SAVE_INTERVAL_MS = 20000

export function useAutosave() {
  useEffect(() => {
    const inGame = () => getLoadingSnapshot().phase === 'entered'
    const save = () => {
      if (inGame() && canSave()) void saveGame()
    }
    const spotTimer = setInterval(() => inGame() && updateSafeSpot(), SPOT_INTERVAL_MS)
    const saveTimer = setInterval(save, SAVE_INTERVAL_MS)
    const stopProgress = subscribeProgress(save)
    const onHide = () => {
      if (document.visibilityState === 'hidden') save()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', save)
    return () => {
      clearInterval(spotTimer)
      clearInterval(saveTimer)
      stopProgress()
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', save)
    }
  }, [])
}
