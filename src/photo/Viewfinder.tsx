import { useSyncExternalStore } from 'react'
import {
  closeViewfinder,
  getShotCount,
  isViewfinderOpen,
  subscribePhoto,
} from './photoState'
import { FRAME_INSET } from './photoConfig'
import './Viewfinder.css'

export function Viewfinder() {
  const open = useSyncExternalStore(subscribePhoto, isViewfinderOpen)
  const shotCount = useSyncExternalStore(subscribePhoto, getShotCount)

  return (
    <>
      <div className={`viewfinder${open ? ' viewfinder--open' : ''}`} aria-hidden={!open}>
        <div className="viewfinder-frame" style={{ inset: `${FRAME_INSET.y}% ${FRAME_INSET.x}%` }}>
          <span className="viewfinder-corner viewfinder-corner--tl" />
          <span className="viewfinder-corner viewfinder-corner--tr" />
          <span className="viewfinder-corner viewfinder-corner--bl" />
          <span className="viewfinder-corner viewfinder-corner--br" />
        </div>
        <div className="viewfinder-reticle" />
        <div className="viewfinder-hint" style={{ bottom: `calc(${FRAME_INSET.y}% - 28px)` }}>
          A : photo &nbsp;·&nbsp; Échap : fermer
        </div>
        <button
          type="button"
          className="viewfinder-close"
          aria-label="Fermer le viseur"
          onClick={closeViewfinder}
        >
          ×
        </button>
      </div>

      {/* La clé change à chaque photo : React recrée l'élément, ce qui
          relance l'animation CSS du flash depuis le début. */}
      {shotCount > 0 && <div key={shotCount} className="photo-flash" />}
    </>
  )
}
