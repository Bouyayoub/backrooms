import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { getLookState } from '../input/lookInput'
import { playerPosition, getEyeHeight, getLocalAnimationName } from '../player/playerState'
import { getConnectionStatus, sendState } from './connection'

// 15 fois par seconde : assez fluide pour que RemotePlayer interpole
// proprement entre deux valeurs, sans envoyer à 60 comme le rendu (inutile
// et plus lourd sur le réseau).
const SEND_INTERVAL = 1 / 15

// Composant sans rendu, vit dans le Canvas pour accéder à useFrame — publie
// périodiquement la position/orientation/animation du joueur local vers le
// serveur, qui la relaie à l'autre joueur.
export function NetworkSync() {
  const accumulator = useRef(0)

  useFrame((_, delta) => {
    if (getConnectionStatus() !== 'connected') return

    accumulator.current += delta
    if (accumulator.current < SEND_INTERVAL) return
    accumulator.current = 0

    sendState({
      x: playerPosition.x,
      y: playerPosition.y,
      z: playerPosition.z,
      yaw: getLookState().yaw,
      eyeHeight: getEyeHeight(),
      animation: getLocalAnimationName(),
    })
  })

  return null
}
