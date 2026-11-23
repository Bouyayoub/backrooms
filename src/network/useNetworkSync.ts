import { useEffect } from 'react'
import { getLookState } from '../input/lookInput'
import { playerPosition, getEyeHeight, getLocalAnimationName, getBodyFacingYaw, isPlayerHiddenFromOthers } from '../player/playerState'
import { getConnectionStatus, sendState } from './connection'
import { beamPower, hasFlashlight, isFlashlightOn } from '../flashlight/flashlightState'

// 15 fois par seconde : assez fluide pour que RemotePlayer interpole
// proprement entre deux valeurs, sans envoyer à 60 comme le rendu (inutile
// et plus lourd sur le réseau).
const SEND_INTERVAL_MS = 1000 / 15

// setInterval plutôt que useFrame : useFrame dépend de requestAnimationFrame,
// que les navigateurs mettent en veille (ou ralentissent très fortement) dès
// qu'un onglet passe en arrière-plan. C'est ce qui faisait disparaître le
// personnage chez l'autre joueur en changeant d'onglet — l'envoi s'arrêtait
// net, jusqu'à dépasser le délai de péremption côté RemotePlayer. setInterval
// continue de tourner en arrière-plan (au pire ralenti à ~1 fois par seconde
// selon les navigateurs, jamais totalement suspendu), ce qui reste sous ce
// délai.
export function useNetworkSync() {
  useEffect(() => {
    const interval = setInterval(() => {
      if (getConnectionStatus() !== 'connected') return

      sendState({
        x: playerPosition.x,
        y: playerPosition.y,
        z: playerPosition.z,
        // Direction du corps : celle imposée (échelle, rebord, levier, caisse...)
        yaw: getBodyFacingYaw() ?? getLookState().yaw,
        eyeHeight: getEyeHeight(),
        animation: getLocalAnimationName(),
        hidden: isPlayerHiddenFromOthers(),
        torch: hasFlashlight(),
        beam: isFlashlightOn()
          ? { yaw: getLookState().yaw, pitch: getLookState().pitch, power: beamPower(performance.now() / 1000) }
          : undefined,
      })
    }, SEND_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [])
}
