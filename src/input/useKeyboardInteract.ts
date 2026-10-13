import { useEffect } from 'react'
import { interact, releaseInteract } from '../interaction/interactionState'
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

    // Pas de filtre e.repeat ici : un relâchement doit toujours compter.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'e') releaseInteract()
    }

    // Fenêtre qui perd le focus (alt-tab) touche enfoncée : le keyup
    // n'arriverait jamais, le bouton resterait maintenu indéfiniment.
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', releaseInteract)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', releaseInteract)
    }
  }, [])
}
