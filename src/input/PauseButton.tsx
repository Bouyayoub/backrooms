import { useSyncExternalStore } from 'react'
import { HAS_MOUSE } from './pointerLock'
import { openPause } from '../menu/pauseState'
import { isOverlayOpen, subscribeOverlays } from '../ui/overlays'
import { isPlayerDead, subscribeDeath } from '../death/deathState'
import { isViewfinderOpen, subscribePhoto } from '../photo/photoState'
import './PauseButton.css'

// BOUTON ROUAGE (téléphone seulement) : ouvre le menu pause, que le clavier
// ouvre avec Échap. Caché par-dessus un autre écran, pendant la mort, et
// dans le viseur de l'appareil photo (sa croix de sortie est au même coin).
export function PauseButton() {
  const overlay = useSyncExternalStore(subscribeOverlays, isOverlayOpen)
  const dead = useSyncExternalStore(subscribeDeath, isPlayerDead)
  const viewfinder = useSyncExternalStore(subscribePhoto, isViewfinderOpen)
  if (HAS_MOUSE || overlay || dead || viewfinder) return null

  return (
    <button type="button" className="pause-button" aria-label="Menu pause" onPointerDown={() => openPause()}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
        <circle cx="12" cy="12" r="6.3" />
      </svg>
    </button>
  )
}
