import { useEffect } from 'react'
import { ensureAmbientStarted } from './soundManager'
import { getLoadingSnapshot } from '../loading/loadingState'

// Démarre le grésillement d'ambiance dès la première interaction (clic ou
// touche) — nécessaire car les navigateurs refusent l'autoplay audio tant
// qu'aucun geste utilisateur n'a eu lieu sur la page. Normalement lancé
// par le clic d'entrée de l'écran de chargement ; ceci n'est qu'un filet de
// sécurité si ce premier essai a été refusé par le navigateur.
export function useAmbientSound() {
  useEffect(() => {
    const start = () => {
      // Pas pendant le chargement : le fichier n'est peut-être pas encore
      // en mémoire, il serait téléchargé une deuxième fois.
      if (getLoadingSnapshot().phase !== 'entered') return
      ensureAmbientStarted()
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
    }

    window.addEventListener('pointerdown', start)
    window.addEventListener('keydown', start)
    return () => {
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
    }
  }, [])
}
