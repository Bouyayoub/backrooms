import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { applyLookDelta } from './lookInput'
import { HAS_MOUSE, isPointerLocked, lockPointer, relockDelay, subscribePointerLock, unlockPointer } from './pointerLock'
import { getCameraBlend } from '../player/playerState'
import { getSettings } from '../settings/settings'
import { isOverlayOpen, subscribeOverlays } from '../ui/overlays'
import { closeViewfinder, isViewfinderOpen } from '../photo/photoState'
import { isPlayerDead } from '../death/deathState'
import { openPause } from '../menu/pauseState'
import { TRAILER_MODE } from '../trailer/trailerMode'

const DRAG_SENSITIVITY = 0.0035 // radians par pixel de glissement (doigt)
const MOUSE_SENSITIVITY = 0.0022 // radians par pixel, souris capturée
// Part de sensibilité retirée quand le zoom du viseur est à son maximum
// (à peu près le rapport entre les deux champs de vision, 45° / 70°)
const VIEWFINDER_SENSITIVITY_REDUCTION = 0.4
// Certains navigateurs envoient parfois un déplacement aberrant juste après
// la capture : ignoré
const MAX_MOUSE_STEP = 400

function sensitivity(base: number) {
  return base * getSettings().sensitivity * (1 - VIEWFINDER_SENSITIVITY_REDUCTION * getCameraBlend())
}

// Composant sans rendu visuel : oriente la caméra. À la souris, elle est
// capturée (voir pointerLock) tant qu'aucun écran n'est ouvert par-dessus le
// jeu ; au doigt, ou si la capture est refusée, en glissant sur l'image. Vit
// dans <Canvas> pour accéder au DOM element via useThree.
export function LookControls() {
  const { gl } = useThree()
  const activePointerId = useRef<number | null>(null)
  const lastPosition = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const element = gl.domElement
    const capture = HAS_MOUSE && !TRAILER_MODE

    const onPointerDown = (e: PointerEvent) => {
      if (isPointerLocked()) return
      if (capture && e.pointerType === 'mouse' && !isOverlayOpen()) lockPointer(element)
      activePointerId.current = e.pointerId
      lastPosition.current = { x: e.clientX, y: e.clientY }
      element.setPointerCapture(e.pointerId)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (isPointerLocked() || activePointerId.current !== e.pointerId) return
      const deltaX = e.clientX - lastPosition.current.x
      const deltaY = e.clientY - lastPosition.current.y
      lastPosition.current = { x: e.clientX, y: e.clientY }
      const scale = sensitivity(DRAG_SENSITIVITY)
      applyLookDelta(deltaX * scale, deltaY * scale)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId.current !== e.pointerId) return
      activePointerId.current = null
    }

    const onMouseMove = (e: MouseEvent) => {
      if (!isPointerLocked()) return
      if (Math.abs(e.movementX) > MAX_MOUSE_STEP || Math.abs(e.movementY) > MAX_MOUSE_STEP) return
      const scale = sensitivity(MOUSE_SENSITIVITY)
      applyLookDelta(e.movementX * scale, e.movementY * scale)
    }

    // Souris pas capturée en pleine partie (Échap a rangé l'appareil photo, ou
    // le navigateur a refusé) : reprise au premier geste, sans devoir cliquer.
    // Trop tôt après une capture perdue, le navigateur refuse : on réessaie
    // dès que possible.
    let retry: number | undefined
    const recapture = () => {
      window.clearTimeout(retry)
      if (!capture || isPointerLocked() || isOverlayOpen() || isPlayerDead()) return
      const delay = relockDelay()
      if (delay === 0) lockPointer(element)
      else retry = window.setTimeout(recapture, delay + 30)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && !(e.target instanceof HTMLInputElement)) recapture()
    }

    // Capture perdue sans qu'un écran se soit ouvert : le joueur a appuyé
    // sur Échap (ou changé de fenêtre)
    const stopLock = subscribePointerLock(() => {
      activePointerId.current = null
      if (isPointerLocked() || isOverlayOpen() || isPlayerDead()) return
      if (isViewfinderOpen()) {
        closeViewfinder()
        recapture()
      } else openPause()
    })

    // Un écran s'ouvre : le curseur revient. Il se ferme : on le reprend
    let wasOpen = isOverlayOpen()
    const stopOverlays = subscribeOverlays(() => {
      const open = isOverlayOpen()
      if (open === wasOpen) return
      wasOpen = open
      if (!capture) return
      if (open) unlockPointer()
      else recapture()
    })

    // Clic droit : action du jeu, pas le menu du navigateur
    const onContextMenu = (e: Event) => e.preventDefault()

    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onPointerUp)
    element.addEventListener('pointercancel', onPointerUp)
    element.addEventListener('contextmenu', onContextMenu)
    document.addEventListener('mousemove', onMouseMove)
    window.addEventListener('keydown', onKeyDown)

    return () => {
      stopLock()
      stopOverlays()
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onPointerUp)
      element.removeEventListener('pointercancel', onPointerUp)
      element.removeEventListener('contextmenu', onContextMenu)
      document.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('keydown', onKeyDown)
      window.clearTimeout(retry)
    }
  }, [gl])

  return null
}
