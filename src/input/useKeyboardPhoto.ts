import { useEffect } from 'react'
import { closeGallery, closeViewfinder, pressCamera } from '../photo/photoState'
import { isBoardOpen } from '../board/boardState'
import { isPhoneMenuOpen } from '../network/phoneState'

// Contrairement au déplacement (event.code, position physique), on teste ici
// event.key : la lettre imprimée sur la touche. Le "A" d'un clavier AZERTY
// est à l'emplacement physique de KeyQ, donc event.code ne conviendrait pas.
// (Sur un clavier QWERTY, cette touche serait aussi celle de "gauche" du
// déplacement — non concerné tant qu'on joue en ZQSD.)
export function useKeyboardPhoto() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key.toLowerCase() === 'a') {
        // Pas d'appareil photo derrière la vue du tableau ou du téléphone
        if (!isBoardOpen() && !isPhoneMenuOpen()) pressCamera()
      } else if (e.key === 'Escape') {
        closeViewfinder()
        closeGallery()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
