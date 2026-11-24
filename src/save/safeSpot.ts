import { getControlOverride, getEyeHeight, getLocomotion, isPlayerGrounded, isScriptedMoveActive, isWading, playerPosition } from '../player/playerState'
import { getLookState } from '../input/lookInput'
import { isPlayerDead } from '../death/deathState'
import { isFloorTransitionActive } from '../scene/floorTransition'
import { zoneAtPoint, type ZoneId } from '../scene/zoneConfig'

// DERNIER ENDROIT SÛR où reprendre la partie : debout au sec, rien en cours,
// hors des lieux où l'on mourrait ou se retrouverait coincé en revenant (noir
// du couloir des néons et du labyrinthe, cabine d'ascenseur en route).

export type SafeSpot = { x: number; z: number; feetY: number; yaw: number }

const UNSAFE: ZoneId[] = ['neon-corridor', 'vent-duct', 'elevator-cabin', 'minus1-cabin', 'minus2-corridor', 'minus2-maze']

let spot: SafeSpot | null = null

export function updateSafeSpot() {
  if (isPlayerDead() || isScriptedMoveActive() || isFloorTransitionActive() || getControlOverride() !== null) return
  if (!isPlayerGrounded() || isWading() || getLocomotion() !== 'walk') return
  const zone = zoneAtPoint(playerPosition.x, playerPosition.z)
  if (!zone || UNSAFE.includes(zone)) return
  spot = {
    x: playerPosition.x,
    z: playerPosition.z,
    feetY: playerPosition.y - getEyeHeight(),
    yaw: getLookState().yaw,
  }
}

export function getSafeSpot() {
  return spot
}
