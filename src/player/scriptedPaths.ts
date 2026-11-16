import type { ScriptedPoint } from './playerState'

// Briques communes des trajets scriptés (levier, bouton, caisse, banc,
// toboggan) : se placer à l'endroit exact où l'animation colle à l'objet.

const WALK_SPEED = 1.4
const TURN_TIME = 0.2

type Spot = { x: number; z: number; feetY: number }

// Direction du corps (yaw, convention du regard : l'avant est
// (-sin yaw, -cos yaw)) pour regarder de `from` vers `to`
export function yawToward(from: { x: number; z: number }, to: { x: number; z: number }, fallback: number) {
  const dx = to.x - from.x
  const dz = to.z - from.z
  return Math.hypot(dx, dz) < 0.05 ? fallback : Math.atan2(-dx, -dz)
}

// Avant et droite d'un yaw
export function forwardOf(yaw: number) {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) }
}
export function rightOf(yaw: number) {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) }
}

// Point à `forward` m devant et `right` m à droite de (x, z), pour un corps
// tourné vers `yaw`
export function offsetFrom(x: number, z: number, yaw: number, forward: number, right: number) {
  const f = forwardOf(yaw)
  const r = rightOf(yaw)
  return { x: x + f.x * forward + r.x * right, z: z + f.z * forward + r.z * right }
}

// Marcher de `here` jusqu'à `spot` (en regardant où l'on va), puis se
// tourner vers `facingYaw`. Renvoie les points et l'instant où la suite
// peut commencer : le point suivant doit être `spot` avec ce `t`.
export function buildApproach(here: Spot, spot: Spot, facingYaw: number) {
  const walkTime = Math.hypot(spot.x - here.x, spot.z - here.z) / WALK_SPEED
  const points: ScriptedPoint[] = [
    { ...here, t: 0, segment: { animation: walkTime > 0.08 ? 'walk' : 'idle', facingYaw: yawToward(here, spot, facingYaw) } },
    { ...spot, t: walkTime, segment: { animation: 'idle', facingYaw } },
  ]
  return { points, t: walkTime + TURN_TIME }
}
