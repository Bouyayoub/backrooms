import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { registerInteractable } from '../interaction/interactionState'
import {
  playerPosition,
  getEyeHeight,
  isScriptedMoveActive,
  requestScriptedMove,
  getScriptedMoveElapsed,
  getControlOverride,
  type ScriptedPoint,
} from '../player/playerState'
import { buildApproach, offsetFrom } from '../player/scriptedPaths'

// LEVIER DE DISJONCTEUR : un boîtier électrique mural avec une poignée
// rotative. Conçu d'après l'animation Mixamo « Pulling Lever » (clip
// « pulllever ») : la main droite saisit une poignée qui pointe vers le
// haut, à hauteur de poitrine, puis l'abaisse de 60° vers la droite. Le
// levier suit la main : son angle est relevé sur le clip (planche d'aperçu,
// &trace=mixamorigRightHandMiddle1), en fonction du temps de l'animation.
// Relever le levier = le même clip joué à l'envers.

export type BreakerLeverDef = {
  id: string
  // Point du mur (au sol) sous le centre du boîtier
  x: number
  z: number
  // Direction du mur vers la salle (vecteur unitaire)
  normal: { x: number; z: number }
  floorY: number
  // Épaisseur du coffret (sa face porte l'axe de la poignée) ; absente =
  // le boîtier gris par défaut
  boxDepth?: number
}

// --- Placement relevé sur le clip, repère du joueur (droite, haut, avant)
// Axe de la poignée : 0,186 m à droite du joueur, à 1,149 m du sol ; la
// face du boîtier à 0,47 m devant lui (la poignée dépasse de 11 cm, la main
// la tient à 0,36 m)
const PIVOT_RIGHT = 0.186
const PIVOT_HEIGHT = 1.149
const FACE_DISTANCE = 0.47
// Boîtier
const BOX_WIDTH = 0.34
const BOX_HEIGHT = 0.46
const BOX_DEPTH = 0.16
// Poignée : rayon jusqu'à la prise, longueur de la prise
const HANDLE_RADIUS = 0.1
const GRIP_LENGTH = 0.11
const CLIP_DURATION = 4.0
const INTERACT_DISTANCE = 1.6

// Angle de la poignée (degrés, depuis la droite du joueur, vers le haut)
// selon le temps du clip : prise à 1,0 s, abaissée à 2,2 s
const LEVER_KEYS: [number, number][] = [
  [0, 92],
  [1.0, 92],
  [1.2, 82],
  [1.4, 64.5],
  [1.6, 47],
  [1.8, 38.7],
  [2.0, 33.4],
  [2.2, 31.5],
]
export const LEVER_UP_ANGLE = LEVER_KEYS[0][1]
export const LEVER_DOWN_ANGLE = LEVER_KEYS[LEVER_KEYS.length - 1][1]

function keyAngle(clipTime: number) {
  if (clipTime <= LEVER_KEYS[0][0]) return LEVER_KEYS[0][1]
  for (let i = 1; i < LEVER_KEYS.length; i++) {
    const [t1, a1] = LEVER_KEYS[i]
    if (clipTime <= t1) {
      const [t0, a0] = LEVER_KEYS[i - 1]
      return a0 + ((a1 - a0) * (clipTime - t0)) / (t1 - t0)
    }
  }
  return LEVER_DOWN_ANGLE
}

// Angle (degrés) `time` secondes après le début de l'animation ; à
// l'envers (relever), le clip part de sa fin
export function leverAngleAt(time: number, reverse: boolean) {
  return keyAngle(reverse ? CLIP_DURATION - time : time)
}

// Le joueur regarde le mur : yaw tel que l'avant = -normal
function facingOf(def: BreakerLeverDef) {
  return Math.atan2(def.normal.x, def.normal.z)
}

// Centre de l'axe de la poignée, sur la face du boîtier (monde)
function pivotOf(def: BreakerLeverDef) {
  const depth = def.boxDepth ?? BOX_DEPTH
  return {
    x: def.x + def.normal.x * depth,
    z: def.z + def.normal.z * depth,
    y: def.floorY + PIVOT_HEIGHT,
  }
}

// Trajet : se placer face au boîtier, puis tirer (ou relever) le levier.
// `animationStart` : instant où l'animation commence (pour le levier).
// Fonction pure : sert aussi à l'aperçu des animations (debug).
export function buildLeverPull(def: BreakerLeverDef, here: ScriptedPoint, reverse: boolean) {
  const facingYaw = facingOf(def)
  const pivot = pivotOf(def)
  // Le pivot est FACE_DISTANCE devant et PIVOT_RIGHT à droite du joueur
  const at = offsetFrom(pivot.x, pivot.z, facingYaw, -FACE_DISTANCE, -PIVOT_RIGHT)
  const spot = { ...at, feetY: def.floorY }
  const approach = buildApproach(here, spot, facingYaw)
  let t = approach.t
  const animationStart = t
  const points: ScriptedPoint[] = [
    ...approach.points,
    { ...spot, t, segment: { animation: 'pulllever', facingYaw, animationTimeScale: reverse ? -1 : 1 } },
    { ...spot, t: (t += CLIP_DURATION) },
  ]
  return { points, duration: t, animationStart }
}

const boxMaterial = new THREE.MeshStandardMaterial({ color: '#59636b', metalness: 0.4, roughness: 0.6 })
const handleMaterial = new THREE.MeshStandardMaterial({ color: '#c3271c', roughness: 0.5 })
const hubMaterial = new THREE.MeshStandardMaterial({ color: '#2b2f33', metalness: 0.6, roughness: 0.4 })

// Instant du clip où la poignée arrive en bas : c'est là que l'action a lieu
const LEVER_DOWN_TIME = LEVER_KEYS[LEVER_KEYS.length - 1][0]

// Modèle seul ; `angle` (degrés) lu à chaque frame. `box` : coffret fourni
// par l'appelant (repère : origine sur l'axe de la poignée, sur la face du
// coffret, -Z vers le mur) à la place du boîtier gris et de son voyant.
export function BreakerLeverModel({
  def,
  angle,
  lit,
  box,
}: {
  def: BreakerLeverDef
  angle: () => number
  lit: () => boolean
  box?: ReactNode
}) {
  const facingYaw = facingOf(def)
  const pivot = pivotOf(def)
  const handleRef = useRef<THREE.Group>(null)
  const lampMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: '#5a1410' }), [])
  useEffect(() => () => lampMaterial.dispose(), [lampMaterial])

  useFrame(() => {
    if (handleRef.current) handleRef.current.rotation.z = THREE.MathUtils.degToRad(angle())
    lampMaterial.color.set(lit() ? '#38ff5a' : '#5a1410')
  })

  // Repère local : X = droite du joueur, Y = haut, Z = vers la salle
  return (
    <group position={[pivot.x, pivot.y, pivot.z]} rotation={[0, facingYaw, 0]}>
      {box ?? (
        <>
          {/* Boîtier, plaqué au mur */}
          <mesh position={[0, -0.03, -BOX_DEPTH / 2]} material={boxMaterial}>
            <boxGeometry args={[BOX_WIDTH, BOX_HEIGHT, BOX_DEPTH]} />
          </mesh>
          {/* Voyant : vert levier abaissé */}
          <mesh position={[-0.11, 0.15, 0.005]} material={lampMaterial}>
            <sphereGeometry args={[0.018, 12, 8]} />
          </mesh>
        </>
      )}
      {/* Poignée rotative : moyeu, bras, prise */}
      <mesh position={[0, 0, 0.015]} rotation={[Math.PI / 2, 0, 0]} material={hubMaterial}>
        <cylinderGeometry args={[0.045, 0.045, 0.03, 20]} />
      </mesh>
      <group ref={handleRef} name="lever-handle">
        <mesh position={[HANDLE_RADIUS / 2, 0, 0.035]} material={handleMaterial}>
          <boxGeometry args={[HANDLE_RADIUS, 0.035, 0.03]} />
        </mesh>
        <mesh position={[HANDLE_RADIUS, 0, 0.02 + GRIP_LENGTH / 2]} rotation={[Math.PI / 2, 0, 0]} material={handleMaterial}>
          <cylinderGeometry args={[0.02, 0.022, GRIP_LENGTH, 14]} />
        </mesh>
      </group>
    </group>
  )
}

type BreakerLeverProps = {
  def: BreakerLeverDef
  // État imposé de l'extérieur (énigme partagée en réseau : abaissé par
  // l'autre joueur) ; absent = le levier garde son propre état
  down?: boolean
  // Ne se relève pas : plus d'interaction une fois abaissé
  oneWay?: boolean
  // Appelé quand la poignée arrive en bas (ou en haut), main dessus
  onChange?: (down: boolean) => void
  box?: ReactNode
}

// Vitesse du levier quand il bouge sans animation (abaissé par l'autre joueur)
const FOLLOW_SPEED = 6

export function BreakerLever({ def, down: imposedDown, oneWay = false, onChange, box }: BreakerLeverProps) {
  const [ownDown, setOwnDown] = useState(false)
  const down = imposedDown ?? ownDown
  const angle = useRef(down ? LEVER_DOWN_ANGLE : LEVER_UP_ANGLE)
  // Animation en cours : sens, instant où la main saisit la poignée, et
  // action déjà faite
  const pull = useRef<{ reverse: boolean; animationStart: number; fired: boolean } | null>(null)
  const downRef = useRef(down)
  useEffect(() => {
    downRef.current = down
  }, [down])

  useFrame((_, delta) => {
    const current = pull.current
    const elapsed = getScriptedMoveElapsed()
    if (current && elapsed !== null) {
      const time = elapsed - current.animationStart
      angle.current = leverAngleAt(time, current.reverse)
      // Poignée arrivée au bout de sa course : l'action a lieu
      const reached = current.reverse ? time >= CLIP_DURATION - LEVER_KEYS[1][0] : time >= LEVER_DOWN_TIME
      if (!current.fired && reached) {
        current.fired = true
        setOwnDown(!current.reverse)
        onChange?.(!current.reverse)
      }
      return
    }
    pull.current = null
    // Sans animation : la poignée rejoint son état (changé par l'autre joueur)
    const target = downRef.current ? LEVER_DOWN_ANGLE : LEVER_UP_ANGLE
    angle.current = THREE.MathUtils.damp(angle.current, target, FOLLOW_SPEED, delta)
  })

  useEffect(() => {
    if (oneWay && down) return
    return registerInteractable({
      id: def.id,
      // Sur le coffret : visé en le regardant, même posté juste devant
      x: def.x + def.normal.x * (def.boxDepth ?? BOX_DEPTH),
      z: def.z + def.normal.z * (def.boxDepth ?? BOX_DEPTH),
      maxDistance: INTERACT_DISTANCE,
      label: down ? 'Relever le levier' : 'Abaisser le levier',
      onInteract: () => {
        if (isScriptedMoveActive() || getControlOverride()) return
        const here = { x: playerPosition.x, z: playerPosition.z, feetY: playerPosition.y - getEyeHeight() }
        const reverse = down
        const move = buildLeverPull(def, here, reverse)
        pull.current = { reverse, animationStart: move.animationStart, fired: false }
        requestScriptedMove(move.points, move.duration)
      },
    })
  }, [def, down, oneWay, onChange])

  return <BreakerLeverModel def={def} angle={() => angle.current} lit={() => downRef.current} box={box} />
}
