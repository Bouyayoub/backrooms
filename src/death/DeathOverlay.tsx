import { useEffect, useSyncExternalStore } from 'react'
import { getDeathPhase, requestRespawn, subscribeDeath } from './deathState'
import { DEV_MODE } from '../debug/devFlag'
import './DeathOverlay.css'

// Écran noir de la mort (phase "blackout"), par-dessus tout le reste. Le
// joueur y reste jusqu'à ce qu'il clique ou appuie sur une touche, comme
// sur l'écran de lancement (les entrées trop tôt sont ignorées, voir
// canRespawn).
export function DeathOverlay() {
  const phase = useSyncExternalStore(subscribeDeath, getDeathPhase)
  const visible = phase === 'blackout'

  useEffect(() => {
    if (!visible) return
    // e.repeat : une touche de déplacement encore enfoncée au moment de la
    // mort ne doit pas faire réapparaître ; il faut un nouvel appui.
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.repeat) requestRespawn()
    }
    // Sur la fenêtre et pas sur l'écran noir : souris capturée, les clics
    // ne lui arrivent pas
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', requestRespawn)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', requestRespawn)
    }
  }, [visible])

  if (!visible) return null

  return (
    <div className="death-overlay">
      <p className="death-overlay__title">Une créature vous a tué</p>
      <p className="death-overlay__subtitle">
        {/* Mode dev (TEMPORAIRE) : les photos sont gardées (voir DeathDirector) */}
        {DEV_MODE ? 'Mode dev : vos photos sont gardées.' : 'Vos photos sont perdues.'}
      </p>
      <p className="death-overlay__respawn">[ cliquez ou appuyez sur une touche pour réapparaître ]</p>
    </div>
  )
}
