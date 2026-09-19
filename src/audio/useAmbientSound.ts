import { useEffect } from 'react'
import { ensureAmbientStarted } from './soundManager'

// Démarre le grésillement d'ambiance dès la première interaction (clic ou
// touche) — nécessaire car les navigateurs refusent l'autoplay audio tant
// qu'aucun geste utilisateur n'a eu lieu sur la page.
export function useAmbientSound() {
  useEffect(() => {
    const start = () => {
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
