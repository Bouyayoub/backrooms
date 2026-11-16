import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { registerInteractable } from '../interaction/interactionState'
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
import { setGroundSurface, removeGroundSurface } from '../scene/ground'

// BANC : s'asseoir (E), animation Mixamo « Sitting Idle » (clip
// « sitidle », boucle). Mixamo n'a pas donné de clip pour s'asseoir : le
// fondu (lent, voir SLOW_CROSSFADE) pendant le pas en arrière en tient lieu.
// Assis, le bassin du clip est à 0,53 m du sol, cuisses à ~0,45 m : le
// dessus du banc est à SEAT_HEIGHT, le bassin au-dessus de son milieu.
// Se lever : E ou n'importe quelle touche de déplacement.

export type BenchDef = {
  id: string
  // Centre de l'assise, et direction du regard de celui qui est assis
  x: number
  z: number
  yaw: number
  floorY: number
  // Longueur du banc (le long du dossier)
  length: number
}

export const SEAT_HEIGHT = 0.45
const SEAT_DEPTH = 0.42
// Debout devant le banc, prêt à s'asseoir
const STAND_FORWARD = 0.55
const SIT_TIME = 0.7
const STAND_TIME = 0.6
export const SIT_EYE_HEIGHT = 1.05
const INTERACT_DISTANCE = 1.6

// S'approcher, se tourner dos au banc, reculer en s'asseyant.
export function buildSitDown(def: BenchDef, here: ScriptedPoint) {
  const front = { ...offsetFrom(def.x, def.z, def.yaw, STAND_FORWARD, 0), feetY: def.floorY }
  const seat = { x: def.x, z: def.z, feetY: def.floorY }
  const approach = buildApproach(here, front, def.yaw)
  let t = approach.t
  const points: ScriptedPoint[] = [
    ...approach.points,
    { ...front, t, segment: { animation: 'sitidle', facingYaw: def.yaw, eyeHeight: SIT_EYE_HEIGHT } },
    { ...seat, t: (t += SIT_TIME) },
  ]
  return { points, duration: t }
}

export function buildStandUp(def: BenchDef) {
  const front = { ...offsetFrom(def.x, def.z, def.yaw, STAND_FORWARD, 0), feetY: def.floorY }
  const points: ScriptedPoint[] = [
    { x: def.x, z: def.z, feetY: def.floorY, t: 0, segment: { animation: 'idle', facingYaw: def.yaw } },
    { ...front, t: STAND_TIME },
  ]
  return { points, duration: STAND_TIME }
}

const woodMaterial = new THREE.MeshLambertMaterial({ color: '#9a7650' })
const legMaterial = new THREE.MeshStandardMaterial({ color: '#3a3f44', metalness: 0.5, roughness: 0.5 })

export function BenchModel({ def }: { def: BenchDef }) {
  const half = def.length / 2 - 0.08
  return (
    <group position={[def.x, def.floorY, def.z]} rotation={[0, def.yaw, 0]}>
      <mesh position={[0, SEAT_HEIGHT - 0.03, 0]} material={woodMaterial}>
        <boxGeometry args={[def.length, 0.06, SEAT_DEPTH]} />
      </mesh>
      {[-half, half].map((x) => (
        <mesh key={x} position={[x, (SEAT_HEIGHT - 0.06) / 2, 0]} material={legMaterial}>
          <boxGeometry args={[0.05, SEAT_HEIGHT - 0.06, SEAT_DEPTH - 0.06]} />
        </mesh>
      ))}
    </group>
  )
}

export function Bench({ def }: { def: BenchDef }) {
  const [seated, setSeated] = useState(false)
  const overrideRef = useRef<ControlOverride | null>(null)

  // L'assise est un bloc de 45 cm : trop haut pour l'enjamber (on le
  // contourne), la caméra n'en tient pas compte
  useEffect(() => {
    const r = def.length / 2
    const d = SEAT_DEPTH / 2
    const corners = [
      offsetFrom(def.x, def.z, def.yaw, d, r),
      offsetFrom(def.x, def.z, def.yaw, -d, -r),
    ]
    setGroundSurface(def.id, {
      bounds: {
        minX: Math.min(corners[0].x, corners[1].x),
        maxX: Math.max(corners[0].x, corners[1].x),
        minZ: Math.min(corners[0].z, corners[1].z),
        maxZ: Math.max(corners[0].z, corners[1].z),
      },
      y: def.floorY + SEAT_HEIGHT,
    })
    return () => removeGroundSurface(def.id)
  }, [def])

  const standUp = () => {
    if (overrideRef.current && getControlOverride() === overrideRef.current) setControlOverride(null)
    overrideRef.current = null
    setSeated(false)
    const move = buildStandUp(def)
    requestScriptedMove(move.points, move.duration)
  }

  useEffect(() => {
    return registerInteractable({
      id: def.id,
      x: def.x,
      z: def.z,
      maxDistance: INTERACT_DISTANCE,
      label: seated ? 'Se lever' : 'S’asseoir',
      onInteract: () => {
        if (seated) {
          // Encore assis (sinon une téléportation l'a fait lever)
          if (getControlOverride() === overrideRef.current) {
            standUp()
            return
          }
          setSeated(false)
        }
        if (isScriptedMoveActive() || getControlOverride()) return
        const here = { x: playerPosition.x, z: playerPosition.z, feetY: playerPosition.y - getEyeHeight() }
        const move = buildSitDown(def, here)
        requestScriptedMove(move.points, move.duration, {}, () => {
          const override: ControlOverride = {
            animation: 'sitidle',
            facingYaw: def.yaw,
            eyeHeight: SIT_EYE_HEIGHT,
            update(_, input) {
              if (input.x !== 0 || input.z !== 0) standUp()
              return { dx: 0, dz: 0 }
            },
          }
          overrideRef.current = override
          setControlOverride(override)
          setSeated(true)
        })
      },
    })
  }, [def, seated])

  return <BenchModel def={def} />
}
