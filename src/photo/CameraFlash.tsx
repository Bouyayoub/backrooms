import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'
import { playerPosition } from '../player/playerState'
import { getLastShotTime } from './photoState'

const FLASH_DURATION = 0.45 // secondes
const FLASH_PEAK_INTENSITY = 120

// Lumière qui part du joueur au moment de la photo. Elle existe en
// permanence (intensité 0 hors flash) : ajouter/retirer une lumière en plein
// jeu obligerait Three.js à recompiler tous les matériaux, d'où un à-coup.
export function CameraFlash() {
  const lightRef = useRef<PointLight>(null)

  useFrame(() => {
    const light = lightRef.current
    if (!light) return

    const elapsed = (performance.now() - getLastShotTime()) / 1000
    const remaining = Math.max(0, 1 - elapsed / FLASH_DURATION)
    // Élevé au carré : éclat brutal puis extinction rapide, plus proche d'un vrai flash
    light.intensity = FLASH_PEAK_INTENSITY * remaining * remaining
    light.position.copy(playerPosition)
  })

  return <pointLight ref={lightRef} color="#fff6e0" intensity={0} distance={20} decay={2} />
}
