import { useState, useSyncExternalStore } from 'react'
import { closeGallery, isGalleryOpen, subscribePhoto } from './photoState'
import { getPhotos, subscribePhotos } from './photoStore'
import { MAX_PHOTOS } from './photoConfig'
import './Gallery.css'

function GalleryScreen() {
  const photos = useSyncExternalStore(subscribePhotos, getPhotos)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const selectedIndex = photos.findIndex((photo) => photo.id === selectedId)
  const selected = selectedIndex === -1 ? null : photos[selectedIndex]

  return (
    <div className="gallery">
      <header className="gallery-header">
        <h2 className="gallery-title">Appareil photo</h2>
        <span className="gallery-count">
          {photos.length} / {MAX_PHOTOS} photos
        </span>
        <button type="button" className="gallery-close" aria-label="Fermer la galerie" onClick={closeGallery}>
          ×
        </button>
      </header>

      {photos.length === 0 ? (
        <p className="gallery-empty">
          Aucune photo pour l'instant.
          <br />
          Ouvre le viseur, cadre, puis déclenche.
        </p>
      ) : (
        <div className="gallery-grid">
          {photos.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              className="gallery-thumb"
              onClick={() => setSelectedId(photo.id)}
            >
              <img src={photo.url} alt={`Photo ${index + 1}`} draggable={false} />
              <span className="gallery-thumb-index">{index + 1}</span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div className="gallery-lightbox" onClick={() => setSelectedId(null)}>
          <img src={selected.url} alt={`Photo ${selectedIndex + 1}`} draggable={false} />
          <span className="gallery-lightbox-caption">
            Photo {selectedIndex + 1} / {photos.length}
          </span>
        </div>
      )}
    </div>
  )
}

export function Gallery() {
  const open = useSyncExternalStore(subscribePhoto, isGalleryOpen)
  return open ? <GalleryScreen /> : null
}
