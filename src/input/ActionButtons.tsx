import { useState, useSyncExternalStore, type PointerEvent } from 'react'
import { requestJump, setCrouchTouch } from './actionInput'
import { isViewfinderOpen, pressCamera, subscribePhoto } from '../photo/photoState'
import './ActionButtons.css'

function CameraIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

export function ActionButtons() {
  const [crouchPressed, setCrouchPressed] = useState(false)
  // Le bouton appareil reste allumé tant que le viseur est ouvert
  const viewfinderOpen = useSyncExternalStore(subscribePhoto, isViewfinderOpen)

  const handleCameraDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pressCamera()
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
      <div
        className={`action-button${crouchPressed ? ' action-button--active' : ''}`}
        onPointerDown={handleCrouchDown}
        onPointerUp={handleCrouchUp}
        onPointerCancel={handleCrouchUp}
      >
        ▼
      </div>
    </div>
  )
}
