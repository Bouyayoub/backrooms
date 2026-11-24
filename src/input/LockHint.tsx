import { useSyncExternalStore } from 'react'
import { HAS_MOUSE, isPointerLocked, subscribePointerLock } from './pointerLock'
import { isOverlayOpen, subscribeOverlays } from '../ui/overlays'
import { TRAILER_MODE } from '../trailer/trailerMode'
import '../menu/menu.css'

// Souris pas capturée en pleine partie (le navigateur l'a refusée, ou Échap
// vient d'être utilisé) : rappelle qu'il suffit de cliquer
export function LockHint() {
  const locked = useSyncExternalStore(subscribePointerLock, isPointerLocked)
  const overlay = useSyncExternalStore(subscribeOverlays, isOverlayOpen)
  if (!HAS_MOUSE || TRAILER_MODE || locked || overlay) return null
  return <div className="lock-hint">Cliquez pour regarder autour de vous</div>
}
