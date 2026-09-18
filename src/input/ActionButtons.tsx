import { useState, type PointerEvent } from 'react'
import { requestJump, setCrouchTouch } from './actionInput'
import './ActionButtons.css'

export function ActionButtons() {
  const [crouchPressed, setCrouchPressed] = useState(false)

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
