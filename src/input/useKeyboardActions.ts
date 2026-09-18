import { useEffect } from 'react'
import { requestJump, setCrouchKeyboard } from './actionInput'

export function useKeyboardActions() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setCrouchKeyboard(true)
      }
      if (e.code === 'Space') {
        e.preventDefault() // évite de faire défiler la page
        requestJump()
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        setCrouchKeyboard(false)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      setCrouchKeyboard(false)
    }
  }, [])
}
