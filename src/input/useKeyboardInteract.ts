import { useEffect } from 'react'
import { interact } from '../interaction/interactionState'
import { closeBoard } from '../board/boardState'

export function useKeyboardInteract() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key.toLowerCase() === 'e') {
        interact()
      } else if (e.key === 'Escape') {
        closeBoard()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
