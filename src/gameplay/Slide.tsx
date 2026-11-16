import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { registerInteractable } from '../interaction/interactionState'
import {
  playerPosition,
  getEyeHeight,
  isScriptedMoveActive,
  requestScriptedMove,
  getControlOverride,
  type ScriptedPoint,
} from '../player/playerState'
import { buildApproach } from '../player/scriptedPaths'
import { setGroundSurface, removeGroundSurface } from '../scene/ground'

// TOBOGGAN (salle A3 des poolrooms) : glissière droite le long de X ou Z,
// d'une plateforme jusqu'au sol. E en haut : on s'assoit et on glisse.
// Animation Mixamo « Dodge While Sitting » (clip « sitdodge ») : assis bas,
// jambes tendues devant, qui se penche de côté au milieu (on dirait qu'il
// prend le virage). Les pieds du clip ne touchent le sol que sur une pente
// d'au moins ~28° (assis à 0,3 m, pieds 0,56 m devant) : la glissière est
// donc raide.

export type SlideDef = {
  id: string
  // Axe et sens de la descente
  axis: 'x' | 'z'
  direction: 1 | -1
  // Haut de la glissière : position (au bord de la plateforme) et hauteur
  startX: number
  startZ: number
  topY: number
  bottomY: number
  // Longueur au sol et largeur
  length: number
  width: number
}

// Le bassin du clip est à 0,395 m au-dessus des pieds du modèle : on
// descend les pieds sous la surface pour que les fesses touchent la pente
const SIT_DROP = 0.3
const SIT_DOWN_TIME = 0.35
const SLIDE_TIME = 1.5
// En bas : se relever en avançant
const RUN_OUT = 0.7
const STAND_TIME = 0.45
// Le clip est accéléré : le mouvement de côté tombe en pleine descente
const SLIDE_ANIMATION_SPEED = 1.6
const SLIDE_EYE_HEIGHT = 0.85
const RAIL_HEIGHT = 0.25
const INTERACT_DISTANCE = 1.6

function along(def: SlideDef, distance: number) {
  return def.axis === 'x'
    ? { x: def.startX + def.direction * distance, z: def.startZ }
    : { x: def.startX, z: def.startZ + def.direction * distance }
}

function surfaceAt(def: SlideDef, distance: number) {
  return def.topY + ((def.bottomY - def.topY) * Math.min(def.length, Math.max(0, distance))) / def.length
}

// Yaw de la descente (l'avant est (-sin, -cos))
function slideYaw(def: SlideDef) {
  return def.axis === 'x' ? Math.atan2(-def.direction, 0) : Math.atan2(0, -def.direction)
}

export function buildSlideRide(def: SlideDef, here: ScriptedPoint) {
  const facingYaw = slideYaw(def)
  // Debout au bord de la plateforme, face à la pente
  const start = { ...along(def, -0.35), feetY: def.topY }
  const approach = buildApproach(here, start, facingYaw)
  let t = approach.t
  const sit = { animation: 'sitdodge' as const, facingYaw, animationTimeScale: SLIDE_ANIMATION_SPEED, eyeHeight: SLIDE_EYE_HEIGHT }
  const points: ScriptedPoint[] = [
    ...approach.points,
    // S'asseoir en haut de la pente
    { ...start, t, segment: sit },
    { ...along(def, 0.05), feetY: def.topY - SIT_DROP, t: (t += SIT_DOWN_TIME), segment: sit },
  ]
  // Glisser en accélérant (distance ∝ temps²)
  const steps = 10
  const slideStart = t
  for (let i = 1; i <= steps; i++) {
    const p = i / steps
    const distance = 0.05 + (def.length - 0.05) * p * p
    points.push({ ...along(def, distance), feetY: surfaceAt(def, distance) - SIT_DROP, t: slideStart + SLIDE_TIME * p, segment: sit })
  }
  t = slideStart + SLIDE_TIME
  // En bas : on se relève en avançant
  points[points.length - 1].segment = { animation: 'idle', facingYaw }
  points.push({ ...along(def, def.length + RUN_OUT), feetY: def.bottomY, t: (t += STAND_TIME) })
  return { points, duration: t }
}

const slideMaterial = new THREE.MeshStandardMaterial({ color: '#2f8fd1', roughness: 0.35, side: THREE.DoubleSide })

export function SlideModel({ def }: { def: SlideDef }) {
  const geometry = useMemo(() => {
    // Fond et rebords : une gouttière en U, de longueur réelle (en pente)
    const drop = def.topY - def.bottomY
    const slope = Math.hypot(def.length, drop)
    const half = def.width / 2
    const shape = [
      [-half, RAIL_HEIGHT],
      [-half, 0],
      [half, 0],
      [half, RAIL_HEIGHT],
    ]
    const positions: number[] = []
    for (let i = 0; i < shape.length - 1; i++) {
      const [ax, ay] = shape[i]
      const [bx, by] = shape[i + 1]
      // Deux triangles par bande, de z = 0 (haut) à z = slope (bas)
      positions.push(ax, ay, 0, bx, by, 0, bx, by, slope, ax, ay, 0, bx, by, slope, ax, ay, slope)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.computeVertexNormals()
    return g
  }, [def])
  useEffect(() => () => geometry.dispose(), [geometry])

  const drop = def.topY - def.bottomY
  const pitch = Math.atan2(drop, def.length)
  const yaw = slideYaw(def) + Math.PI
  // La gouttière part du haut (startX/Z, topY) et descend le long de +Z local
  return (
    <group position={[def.startX, def.topY, def.startZ]} rotation={[0, yaw, 0]}>
      <mesh geometry={geometry} material={slideMaterial} rotation={[pitch, 0, 0]} />
    </group>
  )
}

export function Slide({ def }: { def: SlideDef }) {
  // La pente est une rampe : on peut la remonter à pied
  useEffect(() => {
    const end = along(def, def.length)
    const half = def.width / 2
    const minAlong = def.axis === 'x' ? Math.min(def.startX, end.x) : Math.min(def.startZ, end.z)
    const maxAlong = def.axis === 'x' ? Math.max(def.startX, end.x) : Math.max(def.startZ, end.z)
    const across = def.axis === 'x' ? def.startZ : def.startX
    const bounds =
      def.axis === 'x'
        ? { minX: minAlong, maxX: maxAlong, minZ: across - half, maxZ: across + half }
        : { minX: across - half, maxX: across + half, minZ: minAlong, maxZ: maxAlong }
    // Rampe : hauteur au bord min de l'axe, puis au bord max
    const highAtMin = def.direction === 1
    setGroundSurface(def.id, {
      bounds,
      y: highAtMin ? def.topY : def.bottomY,
      ramp: { axis: def.axis, toY: highAtMin ? def.bottomY : def.topY },
      thickness: 0.1,
    })
    return () => removeGroundSurface(def.id)
  }, [def])

  useEffect(() => {
    const top = along(def, -0.2)
    return registerInteractable({
      id: def.id,
      x: top.x,
      z: top.z,
      maxDistance: INTERACT_DISTANCE,
      label: 'Glisser',
      onInteract: () => {
        if (isScriptedMoveActive() || getControlOverride()) return
        const feetY = playerPosition.y - getEyeHeight()
        // Seulement depuis la plateforme du haut
        if (Math.abs(feetY - def.topY) > 0.3) return
        const move = buildSlideRide(def, { x: playerPosition.x, z: playerPosition.z, feetY })
        requestScriptedMove(move.points, move.duration)
      },
    })
  }, [def])

  return <SlideModel def={def} />
}
