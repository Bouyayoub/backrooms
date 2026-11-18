import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DUCT_BOTTOM_Y, DUCT_CENTER_Y, DUCT_DEPTH, DUCT_TOP_Y, GRILLE_HEIGHT, GRILLE_WIDTH, type GrilleDef } from './ventDuct'
import { localRole, type Entity66 } from './entity66State'
import { setVentCrawl, setVentRattle, setEntityBreath, playEntityScream, playGrilleFall } from '../audio/soundManager'
import { getEyeHeight, playerPosition } from '../player/playerState'
import { getRemoteState } from '../network/remotePlayerState'
import { triggerDeath, isPlayerDead } from '../death/deathState'
import { groundHeightAt } from '../scene/ground'
import { ModelBoundary } from '../scene/ModelBoundary'
import { SmilerModel, SMILER_PATH } from './SmilerModel'

// ENTITÉ 66 : ce qu'on en voit et ce qu'on en entend (son comportement est
// dans entity66State.ts). Elle-même n'est presque jamais visible : on l'entend
// ramper dans le conduit quand elle accourt (son placé à gauche ou à
// droite), les grilles tremblent quand elle les secoue, puis elle surgit :
// une ombre derrière les barreaux, deux yeux qui brillent, des doigts trop
// longs agrippés à la grille. Dans une salle mortelle, elle peut aussi
// sortir : la grille tombe, et une longue silhouette noire aux bras trop
// longs se jette sur le joueur. Formes volontairement simples (quelques
// formes noires, matériaux sans éclairage) : peu coûteuses.

// --- Grilles -------------------------------------------------------------------------
// Repère d'une grille : X le long du conduit, Y vers le haut, +Z vers la salle
const FRAME = 0.03
const BAR = 0.012
const BAR_COUNT = 12

function buildGrilleGeometry() {
  const parts: THREE.BufferGeometry[] = []
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
  const halfW = GRILLE_WIDTH / 2
  const halfH = GRILLE_HEIGHT / 2
  // Cadre
  add(GRILLE_WIDTH + FRAME * 2, FRAME, 0.025, 0, halfH + FRAME / 2, 0)
  add(GRILLE_WIDTH + FRAME * 2, FRAME, 0.025, 0, -halfH - FRAME / 2, 0)
  add(FRAME, GRILLE_HEIGHT, 0.025, -halfW - FRAME / 2, 0, 0)
  add(FRAME, GRILLE_HEIGHT, 0.025, halfW + FRAME / 2, 0, 0)
  // Barreaux verticaux et une traverse
  for (let i = 1; i <= BAR_COUNT; i++) {
    add(BAR, GRILLE_HEIGHT, BAR, -halfW + (GRILLE_WIDTH * i) / (BAR_COUNT + 1), 0, 0)
  }
  add(GRILLE_WIDTH, BAR, BAR, 0, 0, -0.004)
  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return merged
}

const grilleMaterial = new THREE.MeshLambertMaterial({ color: '#55595b' })
// Intérieur du conduit, vu à travers les grilles : le noir
// (gris très sombre plutôt que noir : la silhouette, noire, s'y découpe)
const darkMaterial = new THREE.MeshBasicMaterial({ color: '#141413', side: THREE.BackSide })

function grilleYaw({ normal }: GrilleDef) {
  return Math.atan2(normal.x, normal.z)
}

// --- Silhouette derrière la grille ---------------------------------------------------
const shadowMaterial = new THREE.MeshBasicMaterial({ color: '#000000' })
const fingerMaterial = new THREE.MeshBasicMaterial({ color: '#070606' })
const EYE_COLOR = new THREE.Color('#fff0c0').multiplyScalar(2)
const GLOW_OPACITY = 0.3
const OUTER_GLOW_OPACITY = 0.12

// Yeux + halo (deux sphères un peu plus grandes, transparentes, en mélange
// additif : elles éclaircissent le noir derrière elles). Un jeu de
// matériaux par usage (apparition, attaque) : leurs opacités sont animées
// séparément.
function makeEyeMaterials() {
  const eye = new THREE.MeshBasicMaterial({ color: EYE_COLOR, toneMapped: false, fog: false, transparent: true })
  const glow = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffb85a'),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: GLOW_OPACITY,
    fog: false,
    toneMapped: false,
  })
  const outerGlow = glow.clone()
  outerGlow.opacity = OUTER_GLOW_OPACITY
  return { eye, glow, outerGlow }
}
type EyeMaterials = ReturnType<typeof makeEyeMaterials>

function setEyesOpacity(materials: EyeMaterials, opacity: number) {
  materials.eye.opacity = opacity
  materials.glow.opacity = GLOW_OPACITY * opacity
  materials.outerGlow.opacity = OUTER_GLOW_OPACITY * opacity
}

const EYE_SPACING = 0.075
const HEAD_DEPTH = -0.17 // derrière la grille (les yeux, devant le visage, à ~10 cm)
const HIDDEN_Y = -50

function Eyes({ materials, scale = 1 }: { materials: EyeMaterials; scale?: number }) {
  return (
    <>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * EYE_SPACING * scale, 0.015 * scale, 0.075 * scale]} scale={scale}>
          <mesh material={materials.eye} scale={[1, 0.6, 1]}>
            <sphereGeometry args={[0.024, 12, 8]} />
          </mesh>
          <mesh material={materials.glow}>
            <sphereGeometry args={[0.045, 12, 8]} />
          </mesh>
          <mesh material={materials.outerGlow}>
            <sphereGeometry args={[0.085, 12, 8]} />
          </mesh>
        </group>
      ))}
    </>
  )
}

// Doigts : une phalange qui passe entre les barreaux, une qui se replie
// par-dessus le bas du cadre (deux mains de 4 doigts)
const FINGERS = [-0.25, -0.215, -0.18, -0.145, 0.145, 0.18, 0.215, 0.25]
const fingerGeometry = new THREE.CylinderGeometry(0.009, 0.011, 1, 6)

function Silhouette({
  groupRef,
  eyesRef,
  fingersRef,
  materials,
}: {
  groupRef: React.RefObject<THREE.Group | null>
  eyesRef: React.RefObject<THREE.Group | null>
  fingersRef: React.RefObject<THREE.Group | null>
  materials: EyeMaterials
}) {
  return (
    <group ref={groupRef} position={[0, HIDDEN_Y, 0]}>
      {/* Tête et épaules : formes noires, presque invisibles dans le noir */}
      <group ref={eyesRef} position={[0, 0.01, HEAD_DEPTH]}>
        <mesh material={shadowMaterial} scale={[0.16, 0.2, 0.14]} position={[0, 0, -0.1]}>
          <sphereGeometry args={[1, 12, 10]} />
        </mesh>
        <mesh material={shadowMaterial} scale={[0.34, 0.12, 0.2]} position={[0, -0.22, -0.2]}>
          <sphereGeometry args={[1, 12, 8]} />
        </mesh>
        <Eyes materials={materials} />
      </group>
      <group ref={fingersRef}>
        {FINGERS.map((x, i) => {
          // Longueurs un peu différentes : des doigts, pas un peigne
          const reach = 0.07 + ((i * 37) % 5) * 0.005
          const hang = 0.09 + ((i * 53) % 4) * 0.012
          return (
            <group key={i} position={[x, -GRILLE_HEIGHT / 2 + 0.012, 0]} rotation={[0, 0, (x > 0 ? -1 : 1) * 0.06]}>
              {/* Phalange qui passe au-dessus du cadre, vers la salle */}
              <mesh material={fingerMaterial} geometry={fingerGeometry} scale={[1, reach, 1]} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, reach / 2 - 0.04]} />
              {/* Bout replié qui pend devant le cadre */}
              <mesh material={fingerMaterial} geometry={fingerGeometry} scale={[0.85, hang, 0.85]} rotation={[-0.2, 0, 0]} position={[0, -hang / 2 + 0.005, reach - 0.035]} />
            </group>
          )
        })}
      </group>
    </group>
  )
}

// --- Corps entier (attaque) ----------------------------------------------------------
// Repère : base au sol, +Z vers la victime. Très grand (2,1 m), maigre, des
// bras qui descendent jusqu'aux genoux et se terminent par de longs doigts.
const limbGeometry = new THREE.CylinderGeometry(0.035, 0.05, 1, 7).translate(0, -0.5, 0)
const BODY_HEIGHT = 2.1
const SHOULDER_Y = 1.62
const ARM_LENGTH = 0.78

function Arm({ side, armRef }: { side: 1 | -1; armRef: (group: THREE.Group | null) => void }) {
  return (
    <group ref={armRef} position={[side * 0.24, SHOULDER_Y, 0]}>
      {/* Bras puis avant-bras, pendant vers le bas (repère : -Y le long du bras) */}
      <mesh material={shadowMaterial} geometry={limbGeometry} scale={[1, ARM_LENGTH, 1]} />
      <group position={[0, -ARM_LENGTH, 0]} rotation={[-0.25, 0, 0]}>
        <mesh material={shadowMaterial} geometry={limbGeometry} scale={[0.8, ARM_LENGTH, 0.8]} />
        {/* Doigts trop longs, écartés */}
        {[-0.05, -0.015, 0.02, 0.05].map((x, i) => (
          <mesh
            key={i}
            material={fingerMaterial}
            geometry={limbGeometry}
            position={[x, -ARM_LENGTH, 0]}
            rotation={[-0.15, 0, x * 3]}
            scale={[0.3, 0.32 + (i % 2) * 0.06, 0.3]}
          />
        ))}
      </group>
    </group>
  )
}

function Body({
  groupRef,
  headRef,
  armRefs,
  materials,
}: {
  groupRef: React.RefObject<THREE.Group | null>
  headRef: React.RefObject<THREE.Group | null>
  armRefs: React.RefObject<(THREE.Group | null)[]>
  materials: EyeMaterials
}) {
  return (
    <group ref={groupRef} position={[0, HIDDEN_Y, 0]}>
      {/* Jambes (presque toujours dans l'eau) */}
      {[-1, 1].map((side) => (
        <mesh key={side} material={shadowMaterial} geometry={limbGeometry} position={[side * 0.1, 1.0, 0]} scale={[1.2, 1.0, 1.2]} />
      ))}
      {/* Torse maigre, un peu voûté */}
      <mesh material={shadowMaterial} position={[0, 1.32, 0.04]} rotation={[0.18, 0, 0]} scale={[0.2, 0.42, 0.13]}>
        <sphereGeometry args={[1, 12, 10]} />
      </mesh>
      <mesh material={shadowMaterial} position={[0, SHOULDER_Y, 0.06]} scale={[0.3, 0.08, 0.12]}>
        <sphereGeometry args={[1, 10, 6]} />
      </mesh>
      {/* Tête allongée, en avant des épaules */}
      <group ref={headRef} position={[0, 1.86, 0.14]}>
        <mesh material={shadowMaterial} scale={[0.12, 0.18, 0.13]}>
          <sphereGeometry args={[1, 12, 10]} />
        </mesh>
        <group position={[0, 0.01, 0.06]}>
          <Eyes materials={materials} scale={0.8} />
        </group>
      </group>
      {([-1, 1] as const).map((side, i) => (
        <Arm
          key={side}
          side={side}
          armRef={(group) => {
            armRefs.current[i] = group
          }}
        />
      ))}
    </group>
  )
}

// --- Sons ------------------------------------------------------------------------------
const cameraPosition = new THREE.Vector3()
const cameraDirection = new THREE.Vector3()
const cameraRight = new THREE.Vector3()
const toSource = new THREE.Vector3()
const point = { x: 0, z: 0 }

// Volume (0 à 1) et panoramique (-1 à 1) d'un son placé en (x, y, z)
function hear(camera: THREE.Camera, x: number, y: number, z: number, reach = 16) {
  toSource.set(x - cameraPosition.x, y - cameraPosition.y, z - cameraPosition.z)
  const distance = toSource.length()
  const volume = Math.pow(THREE.MathUtils.clamp(1 - (distance - 2) / reach, 0, 1), 1.4)
  cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion)
  const pan = distance > 0.01 ? toSource.normalize().dot(cameraRight) * 0.85 : 0
  return { volume, pan }
}

// Les sons de l'Entité passent par des canaux uniques (soundManager) : seule
// l'Entité de la salle la plus proche du joueur les pilote
const roomDistances = new Map<string, number>()
function isSoundOwner(id: string, distance: number) {
  roomDistances.set(id, distance)
  for (const [other, d] of roomDistances) if (other !== id && d < distance) return false
  return true
}

// 0,5 → 1 : sortie brusque (avec un rebond), pas un fondu
function surgeCurve(t: number) {
  const c = 2.2
  const u = t - 1
  return 1 + (c + 1) * u * u * u + c * u * u
}
const smooth = THREE.MathUtils.smoothstep

// --- Chronologie de l'attaque (secondes depuis son début) -----------------------------
// Elle tombe du conduit avec la grille, se redresse en se ruant vers la
// victime, crie bras levés (révélation de la mort), puis se jette sur elle
// (attaque), et l'écran passe au noir. Mêmes instants que la mort (voir
// deathState.jumpscareTimes : révélation à ATTACK_REVEAL, puis +0,8 s, +0,8 s)
const ATTACK_DROP = 0.45
const ATTACK_REVEAL = 0.9
const ATTACK_LUNGE = ATTACK_REVEAL + 0.8
const ATTACK_END = ATTACK_LUNGE + 0.8
// Distance à la victime au moment du cri
const ATTACK_DISTANCE = 1.25
// Instant de l'attaque où commence le cri du Smiler (il atterrit)
const SMILER_CLIP_START = ATTACK_DROP

// Le joueur tué : position (pieds) au début de l'attaque
function victimFeet(victim: 'host' | 'guest', out: { x: number; y: number; z: number }) {
  if (victim === localRole()) {
    out.x = playerPosition.x
    out.z = playerPosition.z
    out.y = playerPosition.y - getEyeHeight()
    return true
  }
  const remote = getRemoteState()
  if (!remote) return false
  out.x = remote.x
  out.z = remote.z
  out.y = remote.y - remote.eyeHeight
  return true
}

// `attackBody` : ce qui sort du conduit pour tuer — le corps d'ombre fait en
// code, ou le Smiler (modèle importé, salle B2)
export function Entity66View({ entity, attackBody = 'shadow' }: { entity: Entity66; attackBody?: 'shadow' | 'smiler' }) {
  const smilerTime = useRef(0)
  const smilerHead = useMemo(() => new THREE.Vector3(0, HIDDEN_Y, 0), [])
  const { duct } = entity.def
  const tuning = entity.tuning
  const grilleGeometry = useMemo(() => buildGrilleGeometry(), [])
  const peekMaterials = useMemo(() => makeEyeMaterials(), [])
  const bodyMaterials = useMemo(() => makeEyeMaterials(), [])
  useEffect(
    () => () => {
      grilleGeometry.dispose()
      ;[peekMaterials, bodyMaterials].forEach((m) => Object.values(m).forEach((material) => material.dispose()))
    },
    [grilleGeometry, peekMaterials, bodyMaterials],
  )
  const grilleRefs = useRef<(THREE.Mesh | null)[]>([])
  const silhouetteRef = useRef<THREE.Group>(null)
  const eyesRef = useRef<THREE.Group>(null)
  const fingersRef = useRef<THREE.Group>(null)
  const bodyRef = useRef<THREE.Group>(null)
  const headRef = useRef<THREE.Group>(null)
  const armRefs = useRef<(THREE.Group | null)[]>([])
  // Attaque en cours : points calculés à son début
  const attack = useRef({ active: false, fallPlayed: false, from: { x: 0, z: 0 }, to: { x: 0, z: 0 }, victim: { x: 0, y: 0, z: 0 } })

  useEffect(
    () => () => {
      roomDistances.delete(entity.def.id)
      setVentCrawl(0, 0)
      setVentRattle(0, 0)
      setEntityBreath(0, 0)
    },
    [entity],
  )

  useFrame(({ camera }, rawDelta) => {
    camera.getWorldPosition(cameraPosition)
    camera.getWorldDirection(cameraDirection)

    // La grille est-elle dans le champ de vision, assez près ?
    const looking = (grille: GrilleDef) => {
      toSource.set(grille.x - cameraPosition.x, grille.y - cameraPosition.y, grille.z - cameraPosition.z)
      if (toSource.length() > tuning.PEEK_DISTANCE) return false
      return toSource.normalize().angleTo(cameraDirection) < tuning.PEEK_ANGLE
    }

    // Debug : elle vient surgir à la grille la plus en face du regard
    if (entity.debugPeekRequested) {
      entity.debugPeekRequested = false
      let best = duct.grilles[0]
      let bestAngle = Infinity
      for (const grille of duct.grilles) {
        toSource.set(grille.x - cameraPosition.x, grille.y - cameraPosition.y, grille.z - cameraPosition.z)
        const angle = toSource.normalize().angleTo(cameraDirection)
        if (angle < bestAngle) {
          bestAngle = angle
          best = grille
        }
      }
      entity.debugPeekAt(best)
    }

    entity.step(rawDelta, looking)

    const phase = entity.phase
    const t = entity.phaseTime
    let rattling = 0
    let shownGrille: GrilleDef | null = null
    if (phase === 'rattle') rattling = t < tuning.RATTLE_TIME ? 1 : 0
    if (phase === 'peek') {
      shownGrille = entity.grille
      rattling = t < tuning.PEEK_EYES_IN ? 1 : 0
    }

    // --- Attaque : préparée à son début
    const state = attack.current
    if (phase === 'attack' && entity.grille && entity.victim) {
      if (!state.active) {
        state.active = true
        state.fallPlayed = false
        const grille = entity.grille
        if (!victimFeet(entity.victim, state.victim)) {
          state.victim.x = entity.victimAt.x
          state.victim.z = entity.victimAt.z
          state.victim.y = groundHeightAt(state.victim.x, state.victim.z)
        }
        // Point de chute : au pied de la grille ; arrêt face à la victime
        state.from.x = grille.x + grille.normal.x * 0.6
        state.from.z = grille.z + grille.normal.z * 0.6
        const dx = state.from.x - state.victim.x
        const dz = state.from.z - state.victim.z
        const d = Math.hypot(dx, dz) || 1
        const stop = Math.min(ATTACK_DISTANCE, d)
        state.to.x = state.victim.x + (dx / d) * stop
        state.to.z = state.victim.z + (dz / d) * stop
        // Le joueur tué, chez lui : sa mort, avec cette mise en scène
        if (entity.victim === localRole() && !isPlayerDead()) {
          const to = { ...state.to }
          const floorY = state.victim.y
          triggerDeath({
            place: () => ({
              monsterX: to.x,
              monsterZ: to.z,
              floorY,
              // Le Smiler : on suit sa tête (son cri l'accroupit)
              get lookY() {
                const head = smilerHead
                return attackBody === 'smiler' && head.y > HIDDEN_Y + 10 ? head.y - 0.05 : floorY + 1.75
              },
              revealAt: ATTACK_REVEAL,
              hideMonster: true,
              breathing: false,
              scream: () => playEntityScream(1),
            }),
          })
        }
      }
    } else if (state.active) {
      state.active = false
    }

    // --- Grilles : celle qu'elle secoue tremble ; celle de l'attaque tombe
    const shaken = rattling > 0 ? entity.grille : null
    duct.grilles.forEach((grille, i) => {
      const mesh = grilleRefs.current[i]
      if (!mesh) return
      if (state.active && grille === entity.grille) {
        // Arrachée : elle bascule et tombe à plat au pied du mur
        const fall = smooth(t, 0, ATTACK_DROP)
        const floorY = groundHeightAt(grille.x + grille.normal.x * 0.5, grille.z + grille.normal.z * 0.5)
        const waterY = Math.max(floorY, state.victim.y) + 0.02
        mesh.position.set(
          grille.x + grille.normal.x * (0.012 + 0.55 * fall),
          grille.y + (waterY - grille.y) * fall * fall,
          grille.z + grille.normal.z * (0.012 + 0.55 * fall),
        )
        mesh.rotation.set(-Math.PI / 2 * fall, grilleYaw(grille), 0.4 * fall, 'YXZ')
        return
      }
      const amount = shaken === grille ? 0.012 : 0
      const jitterAlong = amount * Math.sin(t * 61) + amount * 0.6 * Math.sin(t * 37 + 1)
      mesh.position.set(
        grille.x + grille.normal.x * 0.012 + (grille.along === 'x' ? jitterAlong : 0),
        grille.y + amount * 0.7 * Math.sin(t * 53 + 2),
        grille.z + grille.normal.z * 0.012 + (grille.along === 'z' ? jitterAlong : 0),
      )
      mesh.rotation.set(0, grilleYaw(grille), amount * 3 * Math.sin(t * 43))
    })
    if (state.active && !state.fallPlayed && t > ATTACK_DROP * 0.8) {
      state.fallPlayed = true
      const grille = entity.grille
      if (grille) playGrilleFall(hear(camera, grille.x, state.victim.y, grille.z).volume)
    }

    // --- Silhouette derrière la grille
    const silhouette = silhouetteRef.current
    const eyes = eyesRef.current
    const fingers = fingersRef.current
    if (silhouette && eyes && fingers) {
      if (shownGrille) {
        silhouette.position.set(shownGrille.x + shownGrille.normal.x * 0.012, shownGrille.y, shownGrille.z + shownGrille.normal.z * 0.012)
        silhouette.rotation.set(0, grilleYaw(shownGrille), 0)
        // Elle surgit d'un coup du fond du conduit jusqu'aux barreaux (avec
        // un léger rebond), les yeux s'allument, clignent, puis elle recule
        const surge = surgeCurve(THREE.MathUtils.clamp((t - tuning.PEEK_EYES_IN) / tuning.PEEK_SURGE, 0, 1))
        const fadeIn = smooth(t, tuning.PEEK_EYES_IN, tuning.PEEK_EYES_IN + 0.12)
        const leave = smooth(t, tuning.PEEK_LEAVE, tuning.PEEK_TIME - 0.2)
        setEyesOpacity(peekMaterials, fadeIn * (1 - leave))
        const blink = Math.abs(t - tuning.PEEK_BLINK) < 0.07 ? 0.1 : 1
        eyes.scale.set(1, blink, 1)
        eyes.position.z = HEAD_DEPTH - 0.3 * (1 - surge) + 0.05 * surge - 0.35 * leave
        // Les doigts agrippent les barreaux en même temps, puis se retirent
        const grip = smooth(t, tuning.PEEK_EYES_IN + 0.05, tuning.PEEK_EYES_IN + 0.2)
        const release = smooth(t, tuning.PEEK_LEAVE - 0.3, tuning.PEEK_LEAVE + 0.1)
        fingers.position.z = -0.12 * (1 - grip * (1 - release))
        fingers.visible = grip * (1 - release) > 0.02
      } else {
        silhouette.position.set(0, HIDDEN_Y, 0)
      }
    }

    // --- Corps entier pendant l'attaque
    const body = bodyRef.current
    const head = headRef.current
    if (body) {
      if (state.active && entity.grille && t < tuning.ATTACK_TIME - 0.5) {
        const grille = entity.grille
        const { from, to, victim } = state
        const toVictimX = victim.x - to.x
        const toVictimZ = victim.z - to.z
        let x: number
        let z: number
        let y = victim.y
        let unfold: number
        if (t < ATTACK_DROP) {
          // Chute depuis la grille, recroquevillée
          const k = t / ATTACK_DROP
          x = grille.x + (from.x - grille.x) * k
          z = grille.z + (from.z - grille.z) * k
          y = DUCT_BOTTOM_Y - BODY_HEIGHT * 0.5 + (victim.y - (DUCT_BOTTOM_Y - BODY_HEIGHT * 0.5)) * k * k
          unfold = 0.45
        } else if (t < ATTACK_REVEAL) {
          // Ruée vers la victime en se dépliant
          const k = smooth(t, ATTACK_DROP, ATTACK_REVEAL)
          x = from.x + (to.x - from.x) * k
          z = from.z + (to.z - from.z) * k
          unfold = 0.45 + 0.55 * k
        } else if (t < ATTACK_LUNGE) {
          x = to.x
          z = to.z
          unfold = 1
        } else {
          // Elle se jette sur la victime, puis reste penchée sur elle
          const k = smooth(t, ATTACK_LUNGE, ATTACK_END)
          const lunge = attackBody === 'smiler' ? 0.5 : 0.75
          x = to.x + toVictimX * lunge * k
          z = to.z + toVictimZ * lunge * k
          unfold = 1 - 0.15 * k
          // Puis elle s'enfonce et disparaît (vu par l'autre joueur)
          y -= smooth(t, ATTACK_END + 1, tuning.ATTACK_TIME - 0.6) * BODY_HEIGHT
        }
        body.position.set(x, y, z)
        const faceX = t < ATTACK_DROP ? grille.normal.x : victim.x - x
        const faceZ = t < ATTACK_DROP ? grille.normal.z : victim.z - z
        // Le corps d'ombre se penche en se jetant ; le Smiler a son propre cri
        const lean = attackBody === 'smiler' ? 0 : 0.35
        body.rotation.set(t >= ATTACK_LUNGE ? lean * smooth(t, ATTACK_LUNGE, ATTACK_END) : 0, Math.atan2(faceX, faceZ), 0, 'YXZ')
        // Le Smiler joue son cri (voir SmilerModel) ; le corps d'ombre se
        // déplie et bouge ses bras lui-même
        smilerTime.current = t - SMILER_CLIP_START
        body.scale.set(1, attackBody === 'smiler' ? 1 : unfold, 1)
        // Bras : pendants, puis levés vers la victime au cri, tendus à l'attaque
        const raise = smooth(t, ATTACK_REVEAL - 0.1, ATTACK_REVEAL + 0.25)
        const reach = smooth(t, ATTACK_LUNGE, ATTACK_LUNGE + 0.3)
        const tremble = t >= ATTACK_REVEAL ? Math.sin(t * 47) * 0.05 : 0
        armRefs.current.forEach((arm, i) => {
          if (!arm) return
          const side = i === 0 ? -1 : 1
          arm.rotation.set(-(0.15 + 1.25 * raise + 0.25 * reach) + tremble, 0, side * (0.08 + 0.45 * raise - 0.35 * reach))
        })
        // Tête : rejetée en arrière au cri, puis en avant
        head?.rotation.set(-0.45 * raise * (1 - reach) + 0.3 * reach + tremble * 0.5, 0, 0.15 * Math.sin(t * 3))
        // Vue de tout près : yeux vifs, halo discret
        setEyesOpacity(bodyMaterials, 1)
        bodyMaterials.glow.opacity = GLOW_OPACITY * 0.55
        bodyMaterials.outerGlow.opacity = OUTER_GLOW_OPACITY * 0.4
      } else {
        body.position.set(0, HIDDEN_Y, 0)
      }
    }

    // --- Sons : seulement l'Entité de la salle la plus proche
    const { faces } = duct
    const outsideX = Math.max(0, faces.west - cameraPosition.x, cameraPosition.x - faces.east)
    const outsideZ = Math.max(0, faces.south - cameraPosition.z, cameraPosition.z - faces.north)
    if (!isSoundOwner(entity.def.id, Math.hypot(outsideX, outsideZ))) return
    duct.pointAt(entity.s, point)
    const crawl = hear(camera, point.x, DUCT_CENTER_Y, point.z)
    // On ne l'entend ramper que lorsqu'elle accourt vers un bruit : immobile
    // ou accroupi, le joueur n'entend que la salle (gouttes)
    const crawlLevel = entity.speed > 0 && phase === 'hunt' ? 1 : 0
    setVentCrawl(crawl.volume * crawlLevel, crawl.pan)
    const grille = entity.grille
    if (grille && rattling > 0) {
      const sound = hear(camera, grille.x, grille.y, grille.z)
      setVentRattle(0.8 * sound.volume, sound.pan)
    } else {
      setVentRattle(0, 0)
    }
    if (shownGrille && t > tuning.PEEK_EYES_IN - 0.2 && t < tuning.PEEK_LEAVE + 0.4) {
      const sound = hear(camera, shownGrille.x, shownGrille.y, shownGrille.z, 10)
      setEntityBreath(sound.volume, sound.pan)
    } else {
      setEntityBreath(0, 0)
    }
    // L'autre joueur entend le cri de loin
    if (state.active && entity.victim !== localRole() && t > ATTACK_REVEAL && t - rawDelta <= ATTACK_REVEAL) {
      playEntityScream(hear(camera, state.to.x, state.victim.y + 1.6, state.to.z, 20).volume)
    }
  })

  return (
    <>
      {duct.grilles.map((grille, i) => {
        const yaw = grilleYaw(grille)
        // Le noir derrière la grille : l'intérieur du conduit
        const back = DUCT_DEPTH / 2
        return (
          <group key={grille.index}>
            <mesh
              ref={(mesh) => {
                grilleRefs.current[i] = mesh
              }}
              geometry={grilleGeometry}
              material={grilleMaterial}
              position={[grille.x, grille.y, grille.z]}
              rotation={[0, yaw, 0]}
            />
            <mesh material={darkMaterial} position={[grille.x - grille.normal.x * back, DUCT_CENTER_Y, grille.z - grille.normal.z * back]} rotation={[0, yaw, 0]}>
              <boxGeometry args={[1.6, DUCT_TOP_Y - DUCT_BOTTOM_Y - 0.04, DUCT_DEPTH - 0.03]} />
            </mesh>
          </group>
        )
      })}
      <Silhouette groupRef={silhouetteRef} eyesRef={eyesRef} fingersRef={fingersRef} materials={peekMaterials} />
      {attackBody === 'smiler' ? (
        <group ref={bodyRef} position={[0, HIDDEN_Y, 0]}>
          <ModelBoundary name={SMILER_PATH}>
            <SmilerModel clipTime={() => smilerTime.current} headOut={smilerHead} />
          </ModelBoundary>
        </group>
      ) : (
        <Body groupRef={bodyRef} headRef={headRef} armRefs={armRefs} materials={bodyMaterials} />
      )}
    </>
  )
}
