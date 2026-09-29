import { useEffect } from 'react'
import { interact } from '../interaction/interactionState'
import { closeBoard } from '../board/boardState'
import { closeDepositResult, getDepositResult } from '../board/deposit'
import { closePhoneMenu } from '../network/phoneState'

export function useKeyboardInteract() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key.toLowerCase() === 'e') {
        interact()
      } else if (e.key === 'Escape') {
        // L'écran de résultat est au-dessus du tableau : on le ferme d'abord.
        // Tableau et téléphone ne sont jamais ouverts en même temps (voir
        // InteractionSystem), l'ordre entre les deux n'a donc pas d'importance.
        if (getDepositResult()) closeDepositResult()
        else {
          closeBoard()
          closePhoneMenu()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
