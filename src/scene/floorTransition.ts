import { playerPosition, getEyeHeight, requestScriptedMove, requestTeleport } from '../player/playerState'
import { setLook } from '../input/lookInput'

// PASSAGE D'UN ÉTAGE À L'AUTRE par un escalier (poolrooms → niveau -2, et
// plus tard dans l'autre sens) : le joueur entre dans le brouillard de
// l'escalier, l'écran passe au noir, il est transporté à l'arrivée, puis
// l'image revient. Tout le jeu garde ainsi un sol à hauteur fixe par étage
// (comme l'ascenseur entre le 0 et le -1).
//
// Déroulé (secondes) : fondu au noir (FADE_OUT), noir (HOLD, le transport
// a lieu au début), retour de l'image (FADE_IN). Le joueur ne bouge pas
// pendant le fondu au noir. Chaque joueur passe pour lui-même.
// Le fondu à l'écran : FloorFade.

const FADE_OUT = 0.9
const HOLD = 0.7
const FADE_IN = 0.9

export type FloorArrival = { x: number; z: number; yaw: number }

let startedAt: number | null = null
let arrival: FloorArrival | null = null
let arrived = false

export function isFloorTransitionActive() {
  return startedAt !== null
}

// Lance le passage, si aucun n'est en cours
export function startFloorTransition(to: FloorArrival) {
  if (startedAt !== null) return
  startedAt = performance.now()
  arrival = to
  arrived = false
  // Immobile sur place pendant le fondu au noir
  const here = { x: playerPosition.x, z: playerPosition.z, feetY: playerPosition.y - getEyeHeight() }
  requestScriptedMove([here, here], FADE_OUT + 0.05, {})
}

// Opacité du noir (0 à 1) ; fait avancer le passage. Appelé à chaque image
// par FloorFade
export function stepFloorTransition() {
  if (startedAt === null) return 0
  const t = (performance.now() - startedAt) / 1000
  if (t >= FADE_OUT && !arrived && arrival) {
    arrived = true
    requestTeleport(arrival.x, arrival.z)
    setLook(arrival.yaw, 0)
  }
  if (t < FADE_OUT) return t / FADE_OUT
  if (t < FADE_OUT + HOLD) return 1
  if (t < FADE_OUT + HOLD + FADE_IN) return 1 - (t - FADE_OUT - HOLD) / FADE_IN
  startedAt = null
  arrival = null
  return 0
}
