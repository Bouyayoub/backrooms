import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { applyLookDelta } from './lookInput'
import { getCameraBlend } from '../player/playerState'

const LOOK_SENSITIVITY = 0.0035 // radians par pixel de glissement
// Part de sensibilité retirée quand le zoom du viseur est à son maximum
// (à peu près le rapport entre les deux champs de vision, 45° / 70°)
const VIEWFINDER_SENSITIVITY_REDUCTION = 0.4

// Composant sans rendu visuel : attache des écouteurs de pointeur directement
// sur le <canvas> pour orienter la caméra au clic/tap + glisser. Vit dans
// <Canvas> pour accéder au DOM element via useThree.
export function LookControls() {
  const { gl } = useThree()
  const activePointerId = useRef<number | null>(null)
  const lastPosition = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const element = gl.domElement

    const onPointerDown = (e: PointerEvent) => {
      activePointerId.current = e.pointerId
      lastPosition.current = { x: e.clientX, y: e.clientY }
      element.setPointerCapture(e.pointerId)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId.current !== e.pointerId) return
      const deltaX = e.clientX - lastPosition.current.x
      const deltaY = e.clientY - lastPosition.current.y
      lastPosition.current = { x: e.clientX, y: e.clientY }
      const sensitivity =
        LOOK_SENSITIVITY * (1 - VIEWFINDER_SENSITIVITY_REDUCTION * getCameraBlend())
      applyLookDelta(deltaX * sensitivity, deltaY * sensitivity)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId.current !== e.pointerId) return
      activePointerId.current = null
    }

    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onPointerUp)
    element.addEventListener('pointercancel', onPointerUp)

    return () => {
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onPointerUp)
      element.removeEventListener('pointercancel', onPointerUp)
    }
  }, [gl])

  return null
}
