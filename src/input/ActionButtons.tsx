import { useState, useSyncExternalStore, type PointerEvent } from 'react'
import { requestJump, setCrouchTouch } from './actionInput'
import {
  isGalleryOpen,
  isViewfinderOpen,
  pressCamera,
  subscribePhoto,
  toggleGallery,
} from '../photo/photoState'
import { getPhotos, subscribePhotos } from '../photo/photoStore'
import {
  getFocusedInteractable,
  interact,
  releaseInteract,
  subscribeInteraction,
} from '../interaction/interactionState'
import './ActionButtons.css'

function InteractIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M5 3l14 8-6 2-2 6z" />
    </svg>
  )
}

function CameraIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

function GalleryIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4 18l5-5 4 4 3-3 4 4" />
    </svg>
  )
}

export function ActionButtons() {
  const [crouchPressed, setCrouchPressed] = useState(false)
  // Les boutons appareil et galerie restent allumés tant que leur mode est ouvert
  const viewfinderOpen = useSyncExternalStore(subscribePhoto, isViewfinderOpen)
  const galleryOpen = useSyncExternalStore(subscribePhoto, isGalleryOpen)
  const photoCount = useSyncExternalStore(subscribePhotos, () => getPhotos().length)
  // Le bouton d'interaction est estompé tant qu'aucun objet n'est visé
  const canInteract = useSyncExternalStore(
    subscribeInteraction,
    () => getFocusedInteractable() !== null,
  )

  const handleInteractDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    interact()
  }

  const handleCameraDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pressCamera()
  }

  const handleGalleryDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    toggleGallery()
  }

  const handleJumpDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    requestJump()
  }

  const handleCrouchDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setCrouchPressed(true)
    setCrouchTouch(true)
  }

  const handleCrouchUp = () => {
    setCrouchPressed(false)
    setCrouchTouch(false)
  }

  return (
    <div className="action-buttons">
      <div
        className={`action-button${viewfinderOpen ? ' action-button--active' : ''}`}
        onPointerDown={handleCameraDown}
      >
        <CameraIcon />
      </div>
      <div className="action-button" onPointerDown={handleJumpDown}>
        ▲
      </div>
      <div className="action-row">
        <div
          className={`action-button${canInteract ? '' : ' action-button--disabled'}`}
          onPointerDown={handleInteractDown}
          onPointerUp={releaseInteract}
          onPointerCancel={releaseInteract}
        >
          <InteractIcon />
        </div>
        <div
          className={`action-button${galleryOpen ? ' action-button--active' : ''}`}
          onPointerDown={handleGalleryDown}
        >
          <GalleryIcon />
          {photoCount > 0 && <span className="action-badge">{photoCount}</span>}
        </div>
        <div
          className={`action-button${crouchPressed ? ' action-button--active' : ''}`}
          onPointerDown={handleCrouchDown}
          onPointerUp={handleCrouchUp}
          onPointerCancel={handleCrouchUp}
        >
          ▼
        </div>
      </div>
    </div>
  )
}
