import { useEffect } from 'react'
import { interact } from '../interaction/interactionState'
import { closeBoard } from '../board/boardState'
import { closeDepositResult, getDepositResult } from '../board/deposit'

export function useKeyboardInteract() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key.toLowerCase() === 'e') {
        interact()
      } else if (e.key === 'Escape') {
        // L'écran de résultat est au-dessus du tableau : on le ferme d'abord
        if (getDepositResult()) closeDepositResult()
        else closeBoard()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
