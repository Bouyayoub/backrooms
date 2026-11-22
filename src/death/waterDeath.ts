import * as THREE from 'three'
import { getEyeHeight, playerPosition, requestScriptedMove } from '../player/playerState'
import { getLookState } from '../input/lookInput'
import { groundHeightAt } from '../scene/ground'
import { triggerDeath } from './deathState'

// MORT DANS L'EAU (Ombre aquatique, hélice du tunnel de la salle F) : la
// mise en scène commune, chez le joueur tué.
// - startDrownDeath : vue à la première personne, regard vers ce qui
//   l'attrape (sous soi, devant), puis, tiré au fond, vers la surface qui
//   s'éloigne en se débattant ; l'effet plein écran est DrownOverlay
//   (eau, écran fendu, sang, noir).
// - startDrag : le corps tiré au fond. Une chute brutale (visible par
//   l'autre joueur), puis caché à l'autre joueur et entraîné, où il reste
//   jusqu'à la réapparition (qui annule le déplacement).

// Écran noir 1,6 s + 1,6 s après le blocage (voir DrownOverlay)
const DROWN_REVEAL_AT = 1.6
// Pendant qu'on coule : hauteur des yeux imposée (couché, traîné au fond)
const DRAG_EYE_HEIGHT = 0.35

// `lockAt` : instant (s) où tout se bloque ; `at` : où le joueur est pris ;
// `lookAt` : ce qu'il regarde au moment d'être pris (lu au blocage)
export function startDrownDeath(lockAt: number, at: { x: number; z: number }, lookAt: () => { x: number; z: number }) {
  const startYaw = getLookState().yaw
  const startPitch = getLookState().pitch
  triggerDeath({
    lockAt,
    place: () => {
      const target = lookAt()
      const dx = target.x - playerPosition.x
      const dz = target.z - playerPosition.z
      const yaw = Math.hypot(dx, dz) > 0.3 ? Math.atan2(-dx, -dz) : startYaw
      return {
        monsterX: at.x,
        monsterZ: at.z,
        hideMonster: true,
        breathing: false,
        scream: () => {},
        revealAt: lockAt + DROWN_REVEAL_AT,
        effect: 'drown',
        look: (t: number) => {
          const u = t - lockAt
          const down = -1.05
          const up = 1.15
          const k = THREE.MathUtils.smoothstep(u, 0.15, 1.1)
          const struggle = u > 0.15 ? 0.06 * Math.sin(u * 23) + 0.04 * Math.sin(u * 37) : 0
          const pitch = u < 0.15 ? THREE.MathUtils.lerp(startPitch, down, u / 0.15) : THREE.MathUtils.lerp(down, up, k)
          return { yaw: yaw + struggle + 0.25 * k, pitch: pitch + struggle * 0.7 }
        },
      }
    },
  })
}

// Le corps entraîné vers un point précis sous l'eau (aspiré par l'hélice du
// tunnel de la salle F) : il coule d'un coup, puis file jusqu'à `to`
export function startDragTo(to: { x: number; z: number; feetY: number }, duration = 1.1) {
  const x = playerPosition.x
  const z = playerPosition.z
  const feetY = playerPosition.y - getEyeHeight()
  requestScriptedMove(
    [
      { x, z, feetY, t: 0 },
      { x, z, feetY: Math.max(to.feetY, feetY - 0.8), t: 0.25, segment: { hidden: true } },
      { ...to, t: duration, segment: { hidden: true } },
      { ...to, t: 600, segment: { hidden: true } },
    ],
    600,
    { passThrough: true, eyeHeight: DRAG_EYE_HEIGHT, animation: 'treadwater' },
  )
}

// `surface` : hauteur de l'eau ; `pull` : direction (unitaire) dans
// laquelle il est entraîné ; `distance` : de combien
export function startDrag(surface: number, pull: { x: number; z: number }, distance = 0.6) {
  const x = playerPosition.x
  const z = playerPosition.z
  const feetY = playerPosition.y - getEyeHeight()
  const bottom = groundHeightAt(x, z, surface)
  const deepY = Math.max(bottom + 0.05, surface - 2.6)
  const pullX = x + pull.x * distance
  const pullZ = z + pull.z * distance
  requestScriptedMove(
    [
      { x, z, feetY, t: 0 },
      { x, z, feetY: Math.max(deepY, feetY - 1), t: 0.3, segment: { hidden: true } },
      { x: pullX, z: pullZ, feetY: deepY, t: 1.2, segment: { hidden: true } },
      { x: pullX, z: pullZ, feetY: deepY, t: 600, segment: { hidden: true } },
    ],
    600,
    { passThrough: true, eyeHeight: DRAG_EYE_HEIGHT, animation: 'treadwater' },
  )
}
