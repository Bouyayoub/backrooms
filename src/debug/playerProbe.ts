import { setLook, getLookState } from '../input/lookInput'
import {
  playerPosition,
  getEyeHeight,
  getLocalAnimationName,
  getLocomotion,
  isPlayerGrounded,
  isScriptedMoveActive,
  getControlOverride,
  requestTeleport,
} from '../player/playerState'
import { getLoadingSnapshot } from '../loading/loadingState'

// OUTIL DE DÉVELOPPEMENT : sonde pour les tests automatiques du jeu
// (tools/capture-game.mjs). Expose dans la console `window.__probe` :
// l'état du joueur (position, pieds, mode, animation...) et de quoi régler
// son regard, ce que le script ne peut pas faire à la souris.
if (import.meta.env.DEV) {
  // Images rendues (pour mesurer la fluidité)
  let frames = 0
  const count = () => {
    frames++
    requestAnimationFrame(count)
  }
  requestAnimationFrame(count)
  Object.defineProperty(window, '__probe', {
    value: {
      get state() {
        return {
          phase: getLoadingSnapshot().phase,
          frames,
          x: Number(playerPosition.x.toFixed(3)),
          z: Number(playerPosition.z.toFixed(3)),
          feetY: Number((playerPosition.y - getEyeHeight()).toFixed(3)),
          eyeHeight: Number(getEyeHeight().toFixed(3)),
          mode: getLocomotion(),
          animation: getLocalAnimationName(),
          grounded: isPlayerGrounded(),
          scripted: isScriptedMoveActive(),
          override: getControlOverride()?.animation ?? null,
          yaw: Number(getLookState().yaw.toFixed(3)),
        }
      },
      // Regard : yaw, et inclinaison (pitch, négatif = vers le bas)
      setYaw(yaw: number, pitch = 0) {
        setLook(yaw, pitch)
      },
      // Se poser en (x, z), sur le sol le plus haut à cet endroit
      teleport(x: number, z: number) {
        requestTeleport(x, z)
      },
    },
    configurable: true,
  })
}
