import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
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
import { buildApproach } from '../player/scriptedPaths'
import { setCollider, removeCollider, boxHitsColliders } from '../scene/colliders'
import type { ZoneBounds } from '../scene/zoneConfig'

// CAISSE À POUSSER (future énigme 11 : caisse sur une plaque). Animations
// Mixamo « Pushing » (clip « push », rejoué sur place) et « Push Stop »
// (« pushstop », la fin : dernière poussée puis on se redresse).
//
// E près d'une face : le joueur se place derrière elle, mains sur la caisse
// (0,78 m entre lui et la face : mains relevées sur la planche d'aperçu),
// puis la caisse a « pris la main » (ControlOverride) : avancer (Z) pousse
// la caisse droit devant à la vitesse du clip, relâcher joue « pushstop »,
// reculer (S) ou E la lâche. La caisse ne traverse ni obstacle ni les
// limites `area`.

export type PushCrateDef = {
  id: string
  // Centre de départ, demi-tailles, hauteur
  x: number
  z: number
  halfX: number
  halfZ: number
  height: number
  floorY: number
  // Rectangle où la caisse peut aller (son emprise entière y reste)
  area: ZoneBounds
}

// Distance entre le joueur et la face poussée
export const PUSH_REACH = 0.78
// Vitesse du clip « push » (son avancée, retirée au reciblage)
export const PUSH_SPEED = 0.36
const PUSH_STOP_DURATION = 1.2
const INTERACT_DISTANCE = 1.9

// Face de la caisse la plus tournée vers le joueur : normale sortante
export function crateFaceToward(cx: number, cz: number, halfX: number, halfZ: number, px: number, pz: number) {
  const dx = px - cx
  const dz = pz - cz
  if (Math.abs(dx) / halfX > Math.abs(dz) / halfZ) return { x: Math.sign(dx) || 1, z: 0 }
  return { x: 0, z: Math.sign(dz) || 1 }
}

// Point où se tenir pour pousser la face de normale `n`
export function pushSpot(cx: number, cz: number, halfX: number, halfZ: number, n: { x: number; z: number }) {
  const half = n.x !== 0 ? halfX : halfZ
  return { x: cx + n.x * (half + PUSH_REACH), z: cz + n.z * (half + PUSH_REACH) }
}

// Se placer derrière la face (pour l'aperçu et le jeu)
export function buildCrateGrab(def: PushCrateDef, cx: number, cz: number, here: ScriptedPoint) {
  const n = crateFaceToward(cx, cz, def.halfX, def.halfZ, here.x, here.z)
  const facingYaw = Math.atan2(n.x, n.z)
  const spot = { ...pushSpot(cx, cz, def.halfX, def.halfZ, n), feetY: def.floorY }
  const approach = buildApproach(here, spot, facingYaw)
  const points: ScriptedPoint[] = [...approach.points, { ...spot, t: approach.t }]
  return { points, duration: approach.t, normal: n, facingYaw }
}

const crateMaterial = new THREE.MeshLambertMaterial({ color: '#8a6a43' })
const frameMaterial = new THREE.MeshLambertMaterial({ color: '#5c4429' })

export function CrateModel({ halfX, halfZ, height }: { halfX: number; halfZ: number; height: number }) {
  const w = halfX * 2
  const d = halfZ * 2
  const bar = 0.07
  return (
    <group>
      <mesh position={[0, height / 2, 0]} material={crateMaterial}>
        <boxGeometry args={[w - 0.02, height - 0.02, d - 0.02]} />
      </mesh>
      {/* Montants aux quatre coins et cadres haut / bas */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (halfX - bar / 2), height / 2, sz * (halfZ - bar / 2)]} material={frameMaterial}>
            <boxGeometry args={[bar, height, bar]} />
          </mesh>
        )),
      )}
      {[bar / 2, height - bar / 2].map((y) => (
        <group key={y}>
          <mesh position={[0, y, 0]} material={frameMaterial}>
            <boxGeometry args={[w, bar, d + 0.004]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export function PushCrate({ def }: { def: PushCrateDef }) {
  const center = useRef({ x: def.x, z: def.z })
  const groupRef = useRef<THREE.Group>(null)
  const [grabbed, setGrabbed] = useState(false)
  const overrideRef = useRef<ControlOverride | null>(null)

  const boundsAt = (x: number, z: number) => ({ minX: x - def.halfX, maxX: x + def.halfX, minZ: z - def.halfZ, maxZ: z + def.halfZ })

  useEffect(() => {
    setCollider(def.id, { ...boundsAt(center.current.x, center.current.z), topY: def.floorY + def.height })
    return () => {
      removeCollider(def.id)
      if (overrideRef.current && getControlOverride() === overrideRef.current) setControlOverride(null)
    }
  }, [def])

  useFrame(() => {
    if (groupRef.current) groupRef.current.position.set(center.current.x, def.floorY, center.current.z)
  })

  const release = () => {
    if (overrideRef.current && getControlOverride() === overrideRef.current) setControlOverride(null)
    overrideRef.current = null
    setGrabbed(false)
  }

  const grab = (normal: { x: number; z: number }, facingYaw: number) => {
    const direction = { x: -normal.x, z: -normal.z }
    let stopTimer = 0
    let wasPushing = false
    const override: ControlOverride = {
      animation: 'idle',
      facingYaw,
      update(delta, input) {
        // Reculer : on lâche la caisse
        if (input.z > 0.5) {
          release()
          return { dx: 0, dz: 0 }
        }
        const pushing = input.z < -0.3
        let moving = false
        if (pushing) {
          const step = PUSH_SPEED * delta
          const nx = center.current.x + direction.x * step
          const nz = center.current.z + direction.z * step
          const box = boundsAt(nx, nz)
          const a = def.area
          const inside = box.minX >= a.minX && box.maxX <= a.maxX && box.minZ >= a.minZ && box.maxZ <= a.maxZ
          if (inside && !boxHitsColliders(box, def.id)) {
            center.current.x = nx
            center.current.z = nz
            setCollider(def.id, { ...box, topY: def.floorY + def.height })
            moving = true
          }
        }
        if (pushing) {
          // Bloquée : on force sur place, au ralenti
          override.animation = 'push'
          override.animationTimeScale = moving ? 1 : 0.25
          stopTimer = 0
        } else if (wasPushing || stopTimer > 0) {
          // On vient de relâcher : fin de poussée, on se redresse
          override.animation = 'pushstop'
          override.animationTimeScale = undefined
          stopTimer += delta
          if (stopTimer >= PUSH_STOP_DURATION) {
            stopTimer = 0
            override.animation = 'idle'
          }
        }
        wasPushing = pushing
        // Le joueur reste collé derrière la face, mains dessus
        const spot = pushSpot(center.current.x, center.current.z, def.halfX, def.halfZ, normal)
        return { dx: spot.x - playerPosition.x, dz: spot.z - playerPosition.z }
      },
    }
    overrideRef.current = override
    setControlOverride(override)
    setGrabbed(true)
  }

  useEffect(() => {
    return registerInteractable({
      id: def.id,
      // Visé depuis n'importe quelle face : point au centre, portée large
      get x() {
        return center.current.x
      },
      get z() {
        return center.current.z
      },
      maxDistance: INTERACT_DISTANCE,
      label: grabbed ? 'Lâcher la caisse' : 'Pousser la caisse',
      onInteract: () => {
        if (grabbed) {
          const stillHolding = getControlOverride() === overrideRef.current
          release()
          // Toujours tenue : on la lâche ; sinon (téléporté), on la reprend
          if (stillHolding) return
        }
        if (isScriptedMoveActive() || getControlOverride()) return
        const here = { x: playerPosition.x, z: playerPosition.z, feetY: playerPosition.y - getEyeHeight() }
        const move = buildCrateGrab(def, center.current.x, center.current.z, here)
        requestScriptedMove(move.points, move.duration, {}, () => grab(move.normal, move.facingYaw))
      },
    })
  }, [def, grabbed])

  return (
    <group ref={groupRef} position={[def.x, def.floorY, def.z]}>
      <CrateModel halfX={def.halfX} halfZ={def.halfZ} height={def.height} />
    </group>
  )
}
