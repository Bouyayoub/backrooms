import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { registerInteractable } from '../interaction/interactionState'
import {
  playerPosition,
  getEyeHeight,
  isScriptedMoveActive,
  requestScriptedMove,
  type ScriptedPoint,
  type ScriptedMoveOptions,
} from '../player/playerState'
import { getEnvironmentMap, nearbyLightLevel } from './skinMaterial'
import { SWIM_WATERLINE } from '../player/locomotionConfig'

// ÉCHELLE DE PISCINE, sur le modèle classique des piscines : deux rampes
// d'inox séparées, chacune un tube qui sort du sol en retrait du bord, monte,
// s'arrondit en col de cygne, redescend en biais vers le bord puis plonge à
// la verticale le long de la paroi ; entre les deux, des marches plates sous
// l'eau. Entièrement générée ici (pas de modèle à télécharger).
//
// On s'en sert avec la touche E : « Monter à l'échelle » depuis le fond,
// « Descendre l'échelle » depuis le bord. Le joueur est alors déplacé tout
// seul (voir requestScriptedMove), tourné vers l'échelle, avec l'animation
// d'escalade (à l'envers pour descendre).

export type PoolLadderDef = {
  id: string
  // Point du bord (au niveau du sol) où l'échelle est accrochée
  x: number
  z: number
  // Direction horizontale du bord vers l'eau (vecteur unitaire)
  outward: { x: number; z: number }
  // Sol au bord, et fond du bassin
  topY: number
  bottomY: number
  // Surface de l'eau, si elle est assez profonde pour nager : l'échelle
  // s'arrête là où l'on flotte (voir SWIM_WATERLINE), pas au fond
  waterY?: number
}

// --- Forme (repère local : z vers l'eau, 0 = le bord ; y = hauteur monde)
const RAIL_SPACING = 0.5
const TUBE_RADIUS = 0.022
// Pied de la rampe, en retrait du bord, et hauteur du début de l'arrondi
const ANCHOR_Z = -0.45
const ANCHOR_RISE = 0.62
// Arrondi du haut (col de cygne), puis descente en biais vers le bord
const TOP_BEND_RADIUS = 0.18
const DIAGONAL_END_ANGLE = (25 * Math.PI) / 180
// Partie verticale, le long de la paroi
const DROP_Z = 0.09
const LOWER_BEND_RADIUS = 0.12
// Marches plates entre les rampes
const TREAD_SPACING = 0.3
const TREAD_DEPTH = 0.11
const TREAD_THICKNESS = 0.025

// --- Montée
const CLIMB_SPEED = 0.75 // m/s sur l'échelle
// Distance au bord du grimpeur (dans l'eau), face aux marches. Plus près,
// genoux et pieds de l'animation traversaient la paroi
const CLIMB_DISTANCE = 0.46
// Pieds sur la dernière marche, sous le bord : fin de l'escalade
const LAST_TREAD_DROP = 0.3
// Marche pour s'approcher de l'échelle, temps pour se tourner vers elle,
// puis pour enjamber le bord et s'avancer sur le sol
const WALK_SPEED = 1.4
const TURN_TIME = 0.2
const STEP_OVER_TIME = 0.4
const STEP_IN_TIME = 0.45
const INTERACT_DISTANCE = 1.4

// Inox brossé, mat : peu de reflets de la pièce d'environnement (qui est
// bien plus claire que les poolrooms), et une rugosité qui les étale
const STEEL_ENV_INTENSITY = 0.15

// Points d'un arc de cercle parcouru dans le sens horaire (vu depuis +x),
// de l'angle `from` à l'angle `to` (to < from)
function arc(cz: number, cy: number, radius: number, from: number, to: number, steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps
    return [cz + radius * Math.cos(angle), cy + radius * Math.sin(angle)] as const
  })
}

// Profil d'une rampe (z, y), du pied sur le sol jusqu'au fond
function railProfile(topY: number, bottomY: number) {
  const points: (readonly [number, number])[] = [[ANCHOR_Z, topY]]
  // Arrondi du haut : de la verticale (angle π) jusqu'au départ du biais
  const top = arc(ANCHOR_Z + TOP_BEND_RADIUS, topY + ANCHOR_RISE, TOP_BEND_RADIUS, Math.PI, DIAGONAL_END_ANGLE, 14)
  points.push(...top)
  // Biais : tangent à l'arrondi, jusqu'à l'aplomb de la partie verticale
  const [z1, y1] = top[top.length - 1]
  const dirZ = Math.sin(DIAGONAL_END_ANGLE)
  const dirY = -Math.cos(DIAGONAL_END_ANGLE)
  // Second arrondi : du biais à la verticale, centré pour finir en DROP_Z
  const centerZ = DROP_Z - LOWER_BEND_RADIUS
  const length = (centerZ + LOWER_BEND_RADIUS * Math.cos(DIAGONAL_END_ANGLE) - z1) / dirZ
  const y2 = y1 + dirY * length
  const centerY = y2 - LOWER_BEND_RADIUS * Math.sin(DIAGONAL_END_ANGLE)
  points.push(...arc(centerZ, centerY, LOWER_BEND_RADIUS, DIAGONAL_END_ANGLE, 0, 6))
  points.push([DROP_Z, bottomY + 0.15])
  return points
}

function railGeometry(topY: number, bottomY: number, x: number) {
  const path = new THREE.CurvePath<THREE.Vector3>()
  const profile = railProfile(topY, bottomY)
  for (let i = 0; i < profile.length - 1; i++) {
    const [za, ya] = profile[i]
    const [zb, yb] = profile[i + 1]
    if (Math.hypot(zb - za, yb - ya) < 1e-4) continue
    path.add(new THREE.LineCurve3(new THREE.Vector3(x, ya, za), new THREE.Vector3(x, yb, zb)))
  }
  return new THREE.TubeGeometry(path, 120, TUBE_RADIUS, 12, false)
}

export function LadderModel({ def }: { def: PoolLadderDef }) {
  const gl = useThree((state) => state.gl)
  const { topY, bottomY } = def

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#a9aeb2',
        metalness: 0.85,
        roughness: 0.55,
        envMap: getEnvironmentMap(gl),
        envMapIntensity: 0,
      }),
    [gl],
  )
  useEffect(() => () => material.dispose(), [material])
  const materialRef = useRef(material)
  useEffect(() => {
    materialRef.current = material
  }, [material])
  useFrame(() => {
    materialRef.current.envMapIntensity = STEEL_ENV_INTENSITY * nearbyLightLevel(def.x, def.z)
  })

  const geometries = useMemo(() => {
    const parts: THREE.BufferGeometry[] = []
    for (const side of [-1, 1]) {
      const x = (side * RAIL_SPACING) / 2
      parts.push(railGeometry(topY, bottomY, x))
      // Collerette au pied de la rampe, sur le sol
      const flange = new THREE.CylinderGeometry(0.045, 0.05, 0.012, 20)
      flange.translate(x, topY + 0.006, ANCHOR_Z)
      parts.push(flange)
    }
    // Marches plates sous le bord, entre les deux rampes
    const treadCount = Math.floor((topY - bottomY - 0.2) / TREAD_SPACING)
    for (let i = 0; i < treadCount; i++) {
      const tread = new THREE.BoxGeometry(RAIL_SPACING - TUBE_RADIUS * 2, TREAD_THICKNESS, TREAD_DEPTH)
      tread.translate(0, topY - TREAD_SPACING * (i + 1), DROP_Z - TREAD_DEPTH / 2 + TUBE_RADIUS)
      parts.push(tread)
    }
    return parts
  }, [topY, bottomY])
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries])

  const rotationY = Math.atan2(def.outward.x, def.outward.z)
  return (
    <group position={[def.x, 0, def.z]} rotation={[0, rotationY, 0]}>
      {geometries.map((geometry, i) => (
        <mesh key={i} geometry={geometry} material={material} />
      ))}
    </group>
  )
}

// Trajet pour monter (depuis le fond) ou descendre (depuis le bord), en
// partant de `here`. En trois phases, chacune avec son animation :
//  1. marcher jusqu'au pied de l'échelle (ou jusqu'au bord, entre les
//     rampes), puis se tourner vers l'échelle ;
//  2. grimper (ou descendre) le long des marches seulement : l'animation
//     d'escalade s'arrête quand les pieds sont sur la dernière marche ;
//  3. enjamber le bord en marchant jusqu'à être debout sur le sol (ou, pour
//     descendre, reculer jusqu'à la dernière marche).
// Fonction pure : sert aussi à l'aperçu des animations (debug).
export function buildLadderClimb(def: PoolLadderDef, here: { x: number; z: number; feetY: number }, fromTop: boolean) {
  const { x, z, outward, topY, bottomY } = def
  const at = (distance: number, feetY: number) => ({ x: x + outward.x * distance, z: z + outward.z * distance, feetY })
  // Corps tourné vers l'échelle (vers le bord), même convention que le
  // regard : l'avant est (-sin yaw, -cos yaw)
  const facingYaw = Math.atan2(outward.x, outward.z)
  const yawToward = (from: { x: number; z: number }, to: { x: number; z: number }) => {
    const dx = to.x - from.x
    const dz = to.z - from.z
    return Math.hypot(dx, dz) < 0.05 ? facingYaw : Math.atan2(-dx, -dz)
  }

  // Les quatre positions clés
  // Pied de l'échelle, dans l'eau : au fond, ou à la hauteur où l'on flotte
  const lowest = def.waterY === undefined ? bottomY : Math.max(bottomY, def.waterY - SWIM_WATERLINE)
  // En montant depuis l'eau : depuis la hauteur où l'on est
  const baseY = fromTop ? lowest : Math.min(Math.max(lowest, here.feetY), topY - LAST_TREAD_DROP)
  const base = at(CLIMB_DISTANCE, baseY)
  const tread = at(CLIMB_DISTANCE, topY - LAST_TREAD_DROP) // sur la dernière marche
  const edge = at(0.05, topY) // un pied posé sur le bord
  const deck = at(-0.6, topY) // debout sur le sol, entre les rampes
  const climbTime = (tread.feetY - base.feetY) / CLIMB_SPEED

  // Phase 1 : marcher jusqu'au point de départ (de face), se tourner
  const start = fromTop ? deck : base
  const walkTime = Math.hypot(start.x - here.x, start.z - here.z) / WALK_SPEED
  const approach: ScriptedPoint[] = [
    { ...here, t: 0, segment: { animation: walkTime > 0.08 ? 'walk' : 'idle', facingYaw: yawToward(here, start) } },
    { ...start, t: walkTime, segment: { animation: 'idle', facingYaw } },
  ]
  let t = walkTime + TURN_TIME

  if (!fromTop) {
    // Phase 2 : grimper ; phase 3 : enjamber le bord
    const points: ScriptedPoint[] = [
      ...approach,
      { ...base, t, segment: { animation: 'climbladder', facingYaw, animationTimeScale: 1 } },
      { ...tread, t: (t += climbTime), segment: { animation: 'walk', facingYaw } },
      { ...edge, t: (t += STEP_OVER_TIME), segment: { animation: 'walk', facingYaw } },
      { ...deck, t: (t += STEP_IN_TIME) },
    ]
    return { points, duration: t, options: {} as ScriptedMoveOptions }
  }
  // Descente : reculer jusqu'à la dernière marche (marche à l'envers),
  // puis descendre les marches (escalade à l'envers)
  const back: ScriptedMoveOptions = { animation: 'walk', facingYaw, animationTimeScale: -1 }
  const points: ScriptedPoint[] = [
    ...approach,
    { ...deck, t, segment: back },
    { ...edge, t: (t += STEP_IN_TIME), segment: back },
    { ...tread, t: (t += STEP_OVER_TIME), segment: { animation: 'climbladder', facingYaw, animationTimeScale: -1 } },
    { ...base, t: (t += climbTime) },
  ]
  return { points, duration: t, options: {} as ScriptedMoveOptions }
}

export function PoolLadder({ def }: { def: PoolLadderDef }) {
  const { id, x, z, outward, topY, bottomY } = def

  // Le joueur est-il en haut (sur le bord) ou en bas (dans le bassin) ?
  // Change le libellé et le sens de la montée
  const [playerAtTop, setPlayerAtTop] = useState(true)
  const atTopRef = useRef(true)
  useFrame(() => {
    const feetY = playerPosition.y - getEyeHeight()
    const atTop = feetY > (topY + bottomY) / 2
    if (atTop !== atTopRef.current) {
      atTopRef.current = atTop
      setPlayerAtTop(atTop)
    }
  })

  useEffect(() => {
    return registerInteractable({
      id,
      x: x + outward.x * 0.2,
      z: z + outward.z * 0.2,
      maxDistance: INTERACT_DISTANCE,
      label: playerAtTop ? 'Descendre l’échelle' : 'Monter à l’échelle',
      onInteract: () => {
        if (isScriptedMoveActive()) return
        // Le trajet part de là où se tient le joueur (sans téléportation)
        const here = { x: playerPosition.x, z: playerPosition.z, feetY: playerPosition.y - getEyeHeight() }
        const climb = buildLadderClimb(def, here, playerAtTop)
        requestScriptedMove(climb.points, climb.duration, climb.options)
      },
    })
  }, [def, id, x, z, outward, playerAtTop])

  return <LadderModel def={def} />
}
