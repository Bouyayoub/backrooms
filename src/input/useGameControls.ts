import { useEffect } from 'react'
import { ACTIONS, actionOf, bindingOf, type ActionId } from './bindings'
import { setKeyboardVector } from './movementInput'
import { requestJump, setCrouchKeyboard } from './actionInput'
import { isPointerLocked } from './pointerLock'
import { interact, releaseInteract } from '../interaction/interactionState'
import { closeBoard, isBoardOpen } from '../board/boardState'
import { closeDepositResult, getDepositResult } from '../board/deposit'
import { closePhoneMenu, isPhoneMenuOpen } from '../network/phoneState'
import { closeGallery, closeViewfinder, isGalleryOpen, isViewfinderOpen, pressCamera, toggleGallery } from '../photo/photoState'
import { closePause, isPauseOpen, openPause } from '../menu/pauseState'
import { isOverlayOpen } from '../ui/overlays'
import { isPlayerDead } from '../death/deathState'
import { getLoadingSnapshot } from '../loading/loadingState'

// TOUTES LES COMMANDES CLAVIER ET SOURIS du jeu (hors regard, voir
// LookControls, et hors touches de debug). Les touches de chaque action sont
// dans bindings ; un bouton de souris ne compte que lorsque la souris est
// capturée par le jeu (sinon il clique sur l'interface).

// Échap : ferme ce qui est ouvert, du dessus vers le dessous, sinon le menu
// pause. (Souris capturée, le navigateur garde cet Échap pour lui : c'est
// alors LookControls qui ouvre la pause.)
function escape() {
  if (getDepositResult()) closeDepositResult()
  else if (isBoardOpen()) closeBoard()
  else if (isPhoneMenuOpen()) closePhoneMenu()
  else if (isGalleryOpen()) closeGallery()
  else if (isViewfinderOpen()) closeViewfinder()
  else if (isPauseOpen()) closePause()
  else if (!isOverlayOpen() && !isPlayerDead()) openPause()
}

function press(action: ActionId) {
  switch (action) {
    case 'jump':
      requestJump()
      break
    case 'crouch':
      setCrouchKeyboard(true)
      break
    case 'interact':
      // La même touche referme le tableau qu'elle a ouvert
      if (isBoardOpen() && !getDepositResult()) closeBoard()
      else interact()
      break
    case 'camera':
      if (!isOverlayOpen()) pressCamera()
      break
    case 'closeCamera':
      closeViewfinder()
      break
    case 'gallery':
      if (isGalleryOpen() || !isOverlayOpen()) toggleGallery()
      break
  }
}

export function useGameControls() {
  useEffect(() => {
    const held = new Set<ActionId>()

    const updateMovement = () => {
      let x = 0
      let z = 0
      if (held.has('forward')) z -= 1
      if (held.has('back')) z += 1
      if (held.has('left')) x -= 1
      if (held.has('right')) x += 1
      const length = Math.hypot(x, z)
      setKeyboardVector(length > 0 ? x / length : 0, length > 0 ? z / length : 0)
    }

    const down = (code: string) => {
      const action = actionOf(code)
      if (!action) return
      const already = held.has(action)
      held.add(action)
      updateMovement()
      if (!already) press(action)
    }
    const up = (code: string) => {
      const action = actionOf(code)
      if (!action) return
      held.delete(action)
      updateMovement()
      if (action === 'crouch') setCrouchKeyboard(false)
      if (action === 'interact') releaseInteract()
    }
    // Fenêtre qui perd le focus (alt-tab) touches enfoncées : leur
    // relâchement n'arriverait jamais
    const releaseAll = () => {
      held.clear()
      updateMovement()
      setCrouchKeyboard(false)
      releaseInteract()
    }

    const usesModifier = () => ACTIONS.some(({ id }) => /^(Control|Alt)/.test(bindingOf(id)))
    const inGame = () => getLoadingSnapshot().phase === 'entered'
    const typing = (e: Event) => e.target instanceof HTMLInputElement && e.target.type !== 'range'

    const onKeyDown = (e: KeyboardEvent) => {
      if (!inGame()) return
      if (e.key === 'Escape') {
        if (!e.repeat) escape()
        return
      }
      if (typing(e) || e.repeat || e.metaKey) return
      // Ctrl ou Alt + une touche : raccourci du navigateur, sauf si Ctrl ou
      // Alt est justement la touche d'une action
      if ((e.ctrlKey || e.altKey) && !usesModifier()) return
      // Défilement de la page (espace, flèches)
      if (actionOf(e.code) && !(e.target instanceof HTMLButtonElement)) e.preventDefault()
      down(e.code)
    }
    const onKeyUp = (e: KeyboardEvent) => up(e.code)
    const onMouseDown = (e: MouseEvent) => {
      if (inGame() && isPointerLocked()) down(`Mouse${e.button}`)
    }
    const onMouseUp = (e: MouseEvent) => up(`Mouse${e.button}`)

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('blur', releaseAll)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('blur', releaseAll)
      releaseAll()
    }
  }, [])
}
