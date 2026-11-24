import { useSyncExternalStore } from 'react'
import {
  closeViewfinder,
  getFullWarningCount,
  getShotCount,
  isViewfinderReady,
  subscribePhoto,
} from './photoState'
import { getPhotos, subscribePhotos } from './photoStore'
import { FRAME_INSET, MAX_PHOTOS } from './photoConfig'
import { useKeyLabel } from '../input/bindings'
import './Viewfinder.css'

export function Viewfinder() {
  // L'interface n'apparaît qu'une fois l'appareil sorti (animation du personnage)
  const open = useSyncExternalStore(subscribePhoto, isViewfinderReady)
  const shotCount = useSyncExternalStore(subscribePhoto, getShotCount)
  const fullWarningCount = useSyncExternalStore(subscribePhoto, getFullWarningCount)
  const photoCount = useSyncExternalStore(subscribePhotos, () => getPhotos().length)
  const photoKey = useKeyLabel('camera')
  const closeKey = useKeyLabel('closeCamera')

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
        <div
          className={`viewfinder-count${photoCount >= MAX_PHOTOS ? ' viewfinder-count--full' : ''}`}
          style={{ top: `calc(${FRAME_INSET.y}% - 26px)`, left: `${FRAME_INSET.x}%` }}
        >
          {photoCount} / {MAX_PHOTOS}
        </div>
        <div className="viewfinder-hint" style={{ bottom: `calc(${FRAME_INSET.y}% - 28px)` }}>
          {photoKey} : photo &nbsp;·&nbsp; {closeKey} : ranger
        </div>
        <button
          type="button"
          className="viewfinder-close"
          aria-label="Fermer le viseur"
          onClick={() => closeViewfinder()}
        >
          ×
        </button>

        {/* Même principe que le flash : la clé relance l'animation à chaque tentative */}
        {fullWarningCount > 0 && (
          <div key={fullWarningCount} className="viewfinder-full">
            Appareil plein : dépose tes photos au tableau
          </div>
        )}
      </div>

      {/* La clé change à chaque photo : React recrée l'élément, ce qui
          relance l'animation CSS du flash depuis le début. */}
      {shotCount > 0 && <div key={shotCount} className="photo-flash" />}
    </>
  )
}
