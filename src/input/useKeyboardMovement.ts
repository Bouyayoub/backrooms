import { useEffect } from 'react'
import { setKeyboardVector } from './movementInput'

// event.code représente la position physique de la touche, indépendamment
// de la disposition clavier. KeyW/A/S/D correspond physiquement à Z/Q/S/D
// en AZERTY — c'est plus fiable que de tester event.key.
const FORWARD_KEYS = ['KeyW', 'ArrowUp']
const BACKWARD_KEYS = ['KeyS', 'ArrowDown']
const LEFT_KEYS = ['KeyA', 'ArrowLeft']
const RIGHT_KEYS = ['KeyD', 'ArrowRight']

export function useKeyboardMovement() {
  useEffect(() => {
    const pressed = new Set<string>()

    const updateVector = () => {
      let x = 0
      let z = 0
      if (FORWARD_KEYS.some((k) => pressed.has(k))) z -= 1
      if (BACKWARD_KEYS.some((k) => pressed.has(k))) z += 1
      if (LEFT_KEYS.some((k) => pressed.has(k))) x -= 1
      if (RIGHT_KEYS.some((k) => pressed.has(k))) x += 1

      const length = Math.hypot(x, z)
      if (length > 0) {
        x /= length
        z /= length
      }
      setKeyboardVector(x, z)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      pressed.add(e.code)
      updateVector()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      pressed.delete(e.code)
      updateVector()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      setKeyboardVector(0, 0)
    }
  }, [])
}
