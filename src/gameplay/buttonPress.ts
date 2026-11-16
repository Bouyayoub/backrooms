import {
  playerPosition,
  getEyeHeight,
  isScriptedMoveActive,
  requestScriptedMove,
  setControlOverride,
  getControlOverride,
  type ControlOverride,
  type ScriptedPoint,
} from '../player/playerState'
import { buildApproach, offsetFrom } from '../player/scriptedPaths'

// APPUYER SUR UN BOUTON avec l'animation Mixamo « Button Pushing » (clip
// « pushbutton »), pour tous les boutons du jeu (pupitres de l'énigme 2,
// boutons du couloir des néons, cabine d'ascenseur, salle de test).
//
// Relevé sur la planche d'aperçu (&trace=mixamorigRightHandIndex4) : l'index
// droit descend sur le bouton DE HAUT EN BAS, 0,35 m devant le joueur et
// 7 cm à sa droite, et s'arrête à 1,035 m du sol, de 1,05 s à 1,42 s du
// clip. Un bouton doit donc être posé à plat, son dessus à BUTTON_TOP.
//
// Le joueur marche jusqu'au bouton, se tourne, appuie. Bouton à
// maintenir : le doigt reste enfoncé (clip figé) tant que la touche est
// tenue, puis le clip reprend (la main se retire).

export type ButtonSpot = {
  // Centre du bouton (vu de dessus), direction du joueur qui appuie, sol
  x: number
  z: number
  yaw: number
  floorY: number
}

export const FINGER_FORWARD = 0.35
export const FINGER_RIGHT = 0.068
// Hauteur du dessus du bouton au-dessus du sol (le doigt s'y arrête)
export const BUTTON_TOP = 1.035
// Hauteur du modèle de bouton industriel (IndustrialButton), de sa base au
// dessus du capuchon rouge : il se pose à BUTTON_TOP - cette hauteur
export const INDUSTRIAL_BUTTON_HEIGHT = 0.171
// Appui du doigt dans le clip
const PRESS_START = 0.95
export const PRESS_FULL = 1.05
const RELEASE_START = 1.42
const RELEASE_END = 1.55
export const PRESS_CLIP_DURATION = 2.4

// Enfoncement du bouton (0 à 1) au temps `time` du clip
export function buttonPressAt(time: number) {
  if (time <= PRESS_START || time >= RELEASE_END) return 0
  if (time < PRESS_FULL) return (time - PRESS_START) / (PRESS_FULL - PRESS_START)
  if (time <= RELEASE_START) return 1
  return 1 - (time - RELEASE_START) / (RELEASE_END - RELEASE_START)
}

// Trajet : se placer, se tourner, appuyer. `until` : arrêter le trajet à cet
// instant du clip (bouton maintenu : au moment où le doigt l'enfonce).
// Fonction pure : sert aussi à l'aperçu des animations (debug).
export function buildButtonPress(button: ButtonSpot, here: ScriptedPoint, until = PRESS_CLIP_DURATION) {
  const at = offsetFrom(button.x, button.z, button.yaw, -FINGER_FORWARD, -FINGER_RIGHT)
  const spot = { ...at, feetY: button.floorY }
  const approach = buildApproach(here, spot, button.yaw)
  let t = approach.t
  const animationStart = t
  const points: ScriptedPoint[] = [
    ...approach.points,
    { ...spot, t, segment: { animation: 'pushbutton', facingYaw: button.yaw } },
    { ...spot, t: (t += until) },
  ]
  return { points, duration: t, animationStart }
}

type PressOptions = {
  // Doigt sur le bouton (appui ponctuel : c'est le moment de l'action)
  onDown?: () => void
  // Bouton maintenu relâché (après onDown)
  onUp?: () => void
}

// Bouton à maintenir. Renvoie `release` (touche relâchée), ou null si le
// joueur est déjà occupé (échelle, caisse...).
export function startHeldButtonPress(button: ButtonSpot, options: PressOptions) {
  if (isScriptedMoveActive() || getControlOverride()) return null
  let released = false
  let down = false
  let override: ControlOverride | null = null
  let remaining = PRESS_CLIP_DURATION - PRESS_FULL

  // Fin du clip (la main se retire), puis on rend la main au joueur
  const finish = () => {
    if (!override) return
    override.animationTimeScale = 1
  }

  const here = { x: playerPosition.x, z: playerPosition.z, feetY: playerPosition.y - getEyeHeight() }
  const move = buildButtonPress(button, here, PRESS_FULL)
  requestScriptedMove(move.points, move.duration, {}, () => {
    // Doigt sur le bouton : clip figé tant que la touche est tenue
    const mine: ControlOverride = {
      animation: 'pushbutton',
      animationTimeScale: released ? 1 : 0,
      facingYaw: button.yaw,
      update(delta) {
        if (mine.animationTimeScale === 1) {
          remaining -= delta
          if (remaining <= 0 && getControlOverride() === mine) setControlOverride(null)
        }
        return { dx: 0, dz: 0 }
      },
    }
    override = mine
    setControlOverride(mine)
    if (!released) {
      down = true
      options.onDown?.()
    }
  })

  return () => {
    if (released) return
    released = true
    if (down) {
      down = false
      options.onUp?.()
    }
    finish()
  }
}

// Bouton à appui simple : l'action a lieu quand le doigt l'enfonce, la
// main se retire aussitôt. Renvoie false si le joueur est occupé.
export function startButtonPress(button: ButtonSpot, onPress: () => void) {
  let release: (() => void) | null = null
  release = startHeldButtonPress(button, {
    onDown: () => {
      onPress()
      release?.()
    },
  })
  return release !== null
}
