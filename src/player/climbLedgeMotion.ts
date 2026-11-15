import { MODEL_SCALE } from './characterModelShared'
import type { ScriptedMoveOptions, ScriptedPoint } from './playerState'

// SE HISSER SUR UN REBORD : trajectoire du joueur pendant l'animation
// « climbledge » (Mixamo « Braced Hang To Crouch », reciblée sur notre
// personnage, voir tools/retarget-mixamo.mjs). Le clip est joué "sur place"
// (bassin figé au-dessus des pieds du modèle) : c'est le joueur qui suit la
// trajectoire du bassin du clip, la caméra avec lui.

// --- Données mesurées sur le clip par le script de reciblage. Unités du
// modèle (× MODEL_SCALE pour le jeu), une image tous les 1/30 s, depuis la
// première image ; « avant » = vers le rebord.
export const CLIMB_LEDGE_FPS = 30
// Montée et avancée du bassin
const RISE = [
  0, 0.007, 0.029, 0.063, 0.107, 0.154, 0.204, 0.257, 0.311, 0.365, 0.417, 0.463, 0.507, 0.553, 0.593, 0.623, 0.645,
  0.666, 0.684, 0.702, 0.718, 0.734, 0.75, 0.765, 0.778, 0.79, 0.799, 0.808, 0.814, 0.816, 0.813, 0.806, 0.796, 0.785,
  0.774,
]
const FORWARD = [
  0, -0.013, -0.036, -0.04, -0.024, -0.007, 0.011, 0.03, 0.05, 0.067, 0.08, 0.087, 0.092, 0.097, 0.101, 0.105, 0.108,
  0.112, 0.116, 0.121, 0.13, 0.141, 0.155, 0.171, 0.187, 0.203, 0.221, 0.239, 0.256, 0.272, 0.284, 0.295, 0.303, 0.309,
  0.313,
]
// 1re image (accroché) : mains au-dessus et en avant du bassin.
// Dernière image (accroupi) : bassin au-dessus des pieds. Dans le clip, le
// bassin est figé à cette hauteur au-dessus des pieds du modèle : les pieds
// du joueur sont donc toujours à HIPS_ABOVE_FEET_END sous le bassin du clip.
const HANDS_ABOVE_HIPS = 0.475
const HANDS_FORWARD_OF_HIPS = 0.207
const HIPS_ABOVE_FEET_END = 0.275

// --- Réglages
// Les mains se posent un peu au-delà du bord
const HAND_GRIP = 0.05
// Debout à la fin : le cercle du joueur (rayon 0,3) entièrement sur le dessus
const STAND_BEYOND_EDGE = 0.35

// Trajet complet. (x, z) : position du joueur au départ, regard `yaw` ;
// `edge` : distance du bord devant lui ; `top` : hauteur du dessus.
export function buildLedgeClimb(x: number, z: number, yaw: number, feet: number, edge: number, top: number) {
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  const last = RISE.length - 1
  // Hauteur du bassin : mains sur le rebord au départ, pieds dessus à la fin
  const hipsStart = top - HANDS_ABOVE_HIPS * MODEL_SCALE
  const hipsEnd = top + HIPS_ABOVE_FEET_END * MODEL_SCALE
  // Avancée du bassin : au départ, les mains au bord ; ensuite, celle du clip
  const hipsForwardStart = edge + HAND_GRIP - HANDS_FORWARD_OF_HIPS * MODEL_SCALE
  const hipsOffset = HIPS_ABOVE_FEET_END * MODEL_SCALE
  const points: ScriptedPoint[] = RISE.map((rise, i) => {
    const hips = hipsStart + ((hipsEnd - hipsStart) * rise) / RISE[last]
    const forward = hipsForwardStart + FORWARD[i] * MODEL_SCALE
    return {
      x: x + fx * forward,
      z: z + fz * forward,
      // Jamais sous le sol de départ (rebord bas : on part en se hissant)
      feetY: Math.max(feet, hips - hipsOffset),
      t: i / CLIMB_LEDGE_FPS,
    }
  })
  // Arrivée : les pieds sur le dessus (dernière pose accroupie), avancé
  // juste assez pour tenir entièrement dessus ; le fondu vers l'animation
  // suivante le relève
  const stand = Math.max(edge + STAND_BEYOND_EDGE, hipsForwardStart + FORWARD[last] * MODEL_SCALE)
  points[last] = { x: x + fx * stand, z: z + fz * stand, feetY: top, t: last / CLIMB_LEDGE_FPS }
  const options: ScriptedMoveOptions = { animation: 'climbledge', facingYaw: yaw }
  return { points, duration: last / CLIMB_LEDGE_FPS, options, standDistance: stand }
}
