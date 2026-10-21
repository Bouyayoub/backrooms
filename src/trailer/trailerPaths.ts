import type { AnimationName } from '../player/characterModelShared'
import type { ActorPose } from './TrailerActors'

// Outils de mise en scène : trajets des personnages et mouvements de caméra,
// tous fonctions pures du temps local du shot (en secondes). Rejouer une
// même image donne toujours exactement le même résultat.

export type Vec3 = [number, number, number]
export type CameraPose = { pos: Vec3; look: Vec3; fov: number; shake?: number }

// Même convention que le joueur : l'avant est (-sin(yaw), -cos(yaw))
export function yawToward(fromX: number, fromZ: number, toX: number, toZ: number) {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ))
}

function lerpAngle(a: number, b: number, k: number) {
  const twoPi = Math.PI * 2
  const delta = ((((b - a + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI
  return a + delta * k
}

export function smoothstep(k: number) {
  const c = Math.min(1, Math.max(0, k))
  return c * c * (3 - 2 * c)
}

// --- Personnages ---------------------------------------------------------------

// Une étape du script d'un personnage :
// - attendre sur place (en tournant éventuellement vers `yaw`)
// - marcher/courir en ligne droite jusqu'à `to`
export type Step =
  | { wait: number; yaw?: number; anim?: AnimationName }
  | { to: [number, number]; speed: number; anim?: AnimationName }

const TURN_TIME = 0.3

export function actorScript(start: { x: number; z: number; yaw: number; anim?: AnimationName }, steps: Step[]) {
  const restAnim = start.anim ?? 'idle'
  return (t: number): ActorPose => {
    let x = start.x
    let z = start.z
    let yaw = start.yaw
    let anim: AnimationName = restAnim
    let clock = 0
    for (const step of steps) {
      if ('wait' in step) {
        const local = t - clock
        const targetYaw = step.yaw ?? yaw
        if (local < step.wait) {
          return { x, z, yaw: lerpAngle(yaw, targetYaw, smoothstep(local / TURN_TIME)), anim: step.anim ?? restAnim }
        }
        yaw = targetYaw
        anim = step.anim ?? restAnim
        clock += step.wait
      } else {
        const dx = step.to[0] - x
        const dz = step.to[1] - z
        const length = Math.hypot(dx, dz)
        const duration = length / step.speed
        const direction = yawToward(x, z, step.to[0], step.to[1])
        const local = t - clock
        if (local < duration) {
          const k = local / duration
          return {
            x: x + dx * k,
            z: z + dz * k,
            // Pivot rapide au début du trajet plutôt qu'un demi-tour instantané
            yaw: lerpAngle(yaw, direction, smoothstep(local / 0.25)),
            anim: step.anim ?? 'run',
          }
        }
        x = step.to[0]
        z = step.to[1]
        yaw = direction
        anim = restAnim
        clock += duration
      }
    }
    return { x, z, yaw, anim }
  }
}

// Durée totale d'un script (pour caler d'autres événements sur sa fin)
export function scriptDuration(start: { x: number; z: number }, steps: Step[]) {
  let x = start.x
  let z = start.z
  let total = 0
  for (const step of steps) {
    if ('wait' in step) total += step.wait
    else {
      total += Math.hypot(step.to[0] - x, step.to[1] - z) / step.speed
      x = step.to[0]
      z = step.to[1]
    }
  }
  return total
}

// --- Caméra -------------------------------------------------------------------

export type CameraKey = { t: number; pos: Vec3; look: Vec3; fov?: number }

// Interpolation adoucie (départ et arrivée en douceur) entre images clés
export function cameraKeys(keys: CameraKey[], shake = 0) {
  return (t: number): CameraPose => {
    let i = 0
    while (i < keys.length - 2 && t > keys[i + 1].t) i++
    const a = keys[i]
    const b = keys[Math.min(i + 1, keys.length - 1)]
    const k = b.t === a.t ? 1 : smoothstep((t - a.t) / (b.t - a.t))
    const mix = (u: Vec3, v: Vec3): Vec3 => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k]
    const fovA = a.fov ?? 60
    const fovB = b.fov ?? fovA
    return { pos: mix(a.pos, b.pos), look: mix(a.look, b.look), fov: fovA + (fovB - fovA) * k, shake }
  }
}
