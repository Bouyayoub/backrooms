import { useRef, useState, type PointerEvent } from 'react'
import { setJoystickVector } from './movementInput'
import './VirtualJoystick.css'

// Doit correspondre à la moitié de la largeur définie dans VirtualJoystick.css
const BASE_RADIUS = 55

export function VirtualJoystick() {
  const baseRef = useRef<HTMLDivElement>(null)
  const activePointerId = useRef<number | null>(null)
  const [handleOffset, setHandleOffset] = useState({ x: 0, y: 0 })

  const updateFromPointer = (clientX: number, clientY: number) => {
    const base = baseRef.current
    if (!base) return
    const rect = base.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2

    let dx = clientX - centerX
    let dy = clientY - centerY
    const distance = Math.hypot(dx, dy)
    if (distance > BASE_RADIUS) {
      dx = (dx / distance) * BASE_RADIUS
      dy = (dy / distance) * BASE_RADIUS
    }

    setHandleOffset({ x: dx, y: dy })
    // dy est déjà négatif quand on tire le joystick vers le haut, ce qui
    // correspond à "avancer" (z négatif) — même convention que le clavier.
    setJoystickVector(dx / BASE_RADIUS, dy / BASE_RADIUS)
  }

  const resetJoystick = () => {
    setHandleOffset({ x: 0, y: 0 })
    setJoystickVector(0, 0)
    activePointerId.current = null
  }

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    activePointerId.current = e.pointerId
    updateFromPointer(e.clientX, e.clientY)
  }

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return
    updateFromPointer(e.clientX, e.clientY)
  }

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return
    resetJoystick()
  }

  return (
    <div
      ref={baseRef}
      className="joystick-base"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div
        className="joystick-handle"
        style={{ transform: `translate(${handleOffset.x}px, ${handleOffset.y}px)` }}
      />
    </div>
  )
}
