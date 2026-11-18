import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  B1_GRILLES,
  B1_DEBUG_KEY,
  DUCT_DEPTH,
  DUCT_BOTTOM_Y,
  DUCT_TOP_Y,
  DUCT_CENTER_Y,
  DUCT_LOOP_LENGTH,
  ENTITY,
  GRILLE_HEIGHT,
  GRILLE_WIDTH,
  ductPointAt,
  type GrilleDef,
} from './b1Config'
import { entity, setEntityPhase, huntToward, moveAlongDuct, nearestGrille } from './b1EntityState'
import { setVentCrawl, setVentRattle, setEntityBreath } from '../audio/soundManager'
import { registerDebugKey } from '../debug/debugKeys'
import { playerPosition } from '../player/playerState'

// ENTITÉ 66 : ce qu'on en voit et ce qu'on en entend (son comportement est
// dans b1EntityState). Elle-même n'est presque jamais visible : on l'entend
// ramper dans le conduit quand elle accourt (son placé à gauche ou à
// droite), les grilles tremblent quand elle les secoue, puis elle surgit :
// une ombre derrière les barreaux, deux yeux qui brillent, des doigts trop
// longs agrippés à la grille. Silhouette volontairement simple (quelques formes
// noires, matériaux sans éclairage) : peu coûteuse.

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
  return mergeGeometries(parts)
}

const grilleMaterial = new THREE.MeshLambertMaterial({ color: '#55595b' })
// Intérieur du conduit, vu à travers les grilles : le noir
// (gris très sombre plutôt que noir : la silhouette, noire, s'y découpe)
const darkMaterial = new THREE.MeshBasicMaterial({ color: '#141413', side: THREE.BackSide })

function grilleYaw({ normal }: GrilleDef) {
  return Math.atan2(normal.x, normal.z)
}

// --- Silhouette ----------------------------------------------------------------------
const shadowMaterial = new THREE.MeshBasicMaterial({ color: '#000000' })
const fingerMaterial = new THREE.MeshBasicMaterial({ color: '#070606' })
const EYE_COLOR = new THREE.Color('#fff0c0').multiplyScalar(2)
const eyeMaterial = new THREE.MeshBasicMaterial({ color: EYE_COLOR, toneMapped: false, fog: false, transparent: true })

// Halo autour des yeux : deux sphères un peu plus grandes, transparentes,
// en mélange additif (elles éclaircissent le noir derrière elles)
const glowMaterial = new THREE.MeshBasicMaterial({
  color: new THREE.Color('#ffb85a'),
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  transparent: true,
  opacity: 0.3,
  fog: false,
  toneMapped: false,
})
const outerGlowMaterial = glowMaterial.clone()
outerGlowMaterial.opacity = 0.12
const GLOW_OPACITY = 0.3
const OUTER_GLOW_OPACITY = 0.12

const EYE_SPACING = 0.075
const HEAD_DEPTH = -0.17 // derrière la grille (les yeux, devant le visage, à ~10 cm)
const HIDDEN_Y = -50

// Doigts : une phalange qui passe entre les barreaux, une qui se replie
// par-dessus le bas du cadre (deux mains de 4 doigts)
const FINGERS = [-0.25, -0.215, -0.18, -0.145, 0.145, 0.18, 0.215, 0.25]
const fingerGeometry = new THREE.CylinderGeometry(0.009, 0.011, 1, 6)

function Silhouette({ groupRef, eyesRef, fingersRef }: {
  groupRef: React.RefObject<THREE.Group | null>
  eyesRef: React.RefObject<THREE.Group | null>
  fingersRef: React.RefObject<THREE.Group | null>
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
        {[-1, 1].map((side) => (
          <group key={side} position={[side * EYE_SPACING, 0.015, 0.075]}>
            <mesh material={eyeMaterial} scale={[1, 0.6, 1]}>
              <sphereGeometry args={[0.024, 12, 8]} />
            </mesh>
            <mesh material={glowMaterial}>
              <sphereGeometry args={[0.045, 12, 8]} />
            </mesh>
            <mesh material={outerGlowMaterial}>
              <sphereGeometry args={[0.085, 12, 8]} />
            </mesh>
          </group>
        ))}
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

// --- Logique, sons, animation --------------------------------------------------------

const point = { x: 0, z: 0 }
const cameraPosition = new THREE.Vector3()
const cameraDirection = new THREE.Vector3()
const cameraRight = new THREE.Vector3()
const toSource = new THREE.Vector3()

// Volume (0 à 1) et panoramique (-1 à 1) d'un son placé en (x, y, z)
function hear(camera: THREE.Camera, x: number, y: number, z: number, reach = 16) {
  toSource.set(x - cameraPosition.x, y - cameraPosition.y, z - cameraPosition.z)
  const distance = toSource.length()
  const volume = Math.pow(THREE.MathUtils.clamp(1 - (distance - 2) / reach, 0, 1), 1.4)
  cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion)
  const pan = distance > 0.01 ? toSource.normalize().dot(cameraRight) * 0.85 : 0
  return { volume, pan }
}

// La grille est-elle dans le champ de vision, assez près ?
function isGrilleInView(grille: GrilleDef) {
  toSource.set(grille.x - cameraPosition.x, grille.y - cameraPosition.y, grille.z - cameraPosition.z)
  const distance = toSource.length()
  if (distance > ENTITY.PEEK_DISTANCE) return false
  return toSource.normalize().angleTo(cameraDirection) < ENTITY.PEEK_ANGLE
}

// La grille la plus en face du regard (debug)
function grilleMostInView() {
  let best: GrilleDef | null = null
  let bestAngle = Infinity
  for (const grille of B1_GRILLES) {
    toSource.set(grille.x - cameraPosition.x, grille.y - cameraPosition.y, grille.z - cameraPosition.z)
    const angle = toSource.normalize().angleTo(cameraDirection)
    if (angle < bestAngle) {
      bestAngle = angle
      best = grille
    }
  }
  return best
}

// Debug : elle vient se montrer à la grille que l'on regarde
let debugRequested = false
registerDebugKey(B1_DEBUG_KEY, 'Salle B1 : l’Entité 66 vient se montrer à la grille regardée', () => {
  debugRequested = true
})

// Temps des étapes de l'apparition (s depuis le début de la phase peek)
const PEEK_EYES_IN = 0.3
const PEEK_SURGE = 0.18 // durée du jaillissement
const PEEK_BLINK = 2.2
const PEEK_LEAVE = 3.2

// 0 → 1 avec un dépassement (rebond) : un mouvement brusque, pas un fondu
function surgeCurve(t: number) {
  const c = 2.2
  const u = t - 1
  return 1 + (c + 1) * u * u * u + c * u * u
}

export function Entity66() {
  const grilleGeometry = useMemo(() => buildGrilleGeometry(), [])
  useEffect(() => () => grilleGeometry.dispose(), [grilleGeometry])
  const grilleRefs = useRef<(THREE.Mesh | null)[]>([])
  const silhouetteRef = useRef<THREE.Group>(null)
  const eyesRef = useRef<THREE.Group>(null)
  const fingersRef = useRef<THREE.Group>(null)

  useEffect(
    () => () => {
      setVentCrawl(0, 0)
      setVentRattle(0, 0)
      setEntityBreath(0, 0)
    },
    [],
  )

  useFrame(({ camera }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    camera.getWorldPosition(cameraPosition)
    camera.getWorldDirection(cameraDirection)

    if (debugRequested) {
      debugRequested = false
      const grille = grilleMostInView() ?? nearestGrille(playerPosition.x, playerPosition.z)
      entity.forcePeek = true
      entity.cooldown = 0
      entity.agitation = 1.2
      // Tout près, pour ne pas attendre qu'elle fasse le tour
      entity.s = grille.s - 3
      huntToward(grille)
    }

    entity.phaseTime += delta
    // Elle ne se calme pas tant qu'elle accourt (sinon, venue de l'autre bout
    // du conduit, elle arriverait apaisée et ne secouerait pas la grille)
    if (entity.phase !== 'hunt') entity.agitation = Math.max(0, entity.agitation - ENTITY.DECAY * delta)
    entity.cooldown = Math.max(0, entity.cooldown - delta)
    let rattling = 0
    let shownGrille: GrilleDef | null = null
    let peekTime = -1

    switch (entity.phase) {
      case 'roam': {
        entity.roamWait -= delta
        if (entity.roamWait <= 0) {
          entity.targetS = entity.s + (Math.random() - 0.5) * 12
          entity.roamWait = 4 + Math.random() * 5
        }
        moveAlongDuct(ENTITY.ROAM_SPEED, delta)
        break
      }
      case 'hunt': {
        if (moveAlongDuct(ENTITY.HUNT_SPEED, delta)) {
          setEntityPhase(entity.agitation >= ENTITY.RATTLE || entity.forcePeek ? 'rattle' : 'lurk')
        }
        break
      }
      case 'lurk': {
        entity.speed = 0
        if (entity.phaseTime > 2) setEntityPhase('roam')
        break
      }
      case 'rattle': {
        entity.speed = 0
        rattling = 1
        const grille = entity.grille
        // Après chaque secousse, elle surgit derrière la grille : dès que le
        // joueur la regarde (alerté par le bruit), sinon à la fin de la secousse
        const looked = entity.phaseTime > ENTITY.RATTLE_MIN && grille !== null && isGrilleInView(grille)
        if (entity.forcePeek || looked || entity.phaseTime > ENTITY.RATTLE_TIME) {
          entity.forcePeek = false
          setEntityPhase('peek')
        }
        break
      }
      case 'peek': {
        entity.speed = 0
        shownGrille = entity.grille
        peekTime = entity.phaseTime
        rattling = peekTime < PEEK_EYES_IN ? 1 : 0
        if (peekTime > ENTITY.PEEK_TIME) startRetreat()
        break
      }
      case 'retreat': {
        if (moveAlongDuct(ENTITY.RETREAT_SPEED, delta) && entity.cooldown <= 0) setEntityPhase('roam')
        break
      }
    }

    // Grilles : celle qu'elle secoue tremble
    const shaken = rattling > 0 ? entity.grille : null
    B1_GRILLES.forEach((grille, i) => {
      const mesh = grilleRefs.current[i]
      if (!mesh) return
      const t = entity.phaseTime
      const amount = shaken === grille ? 0.012 : 0
      const jitterAlong = amount * Math.sin(t * 61) + amount * 0.6 * Math.sin(t * 37 + 1)
      mesh.position.set(
        grille.x + grille.normal.x * 0.012 + (grille.along === 'x' ? jitterAlong : 0),
        grille.y + amount * 0.7 * Math.sin(t * 53 + 2),
        grille.z + grille.normal.z * 0.012 + (grille.along === 'z' ? jitterAlong : 0),
      )
      mesh.rotation.set(0, grilleYaw(grille), amount * 3 * Math.sin(t * 43))
    })

    // Silhouette
    const silhouette = silhouetteRef.current
    const eyes = eyesRef.current
    const fingers = fingersRef.current
    if (silhouette && eyes && fingers) {
      if (shownGrille && peekTime >= 0) {
        silhouette.position.set(
          shownGrille.x + shownGrille.normal.x * 0.012,
          shownGrille.y,
          shownGrille.z + shownGrille.normal.z * 0.012,
        )
        silhouette.rotation.set(0, grilleYaw(shownGrille), 0)
        // Elle surgit d'un coup du fond du conduit jusqu'aux barreaux (avec un
        // léger rebond), les yeux s'allument, clignent, puis elle recule dans le noir
        const surge = surgeCurve(THREE.MathUtils.clamp((peekTime - PEEK_EYES_IN) / PEEK_SURGE, 0, 1))
        const fadeIn = THREE.MathUtils.smoothstep(peekTime, PEEK_EYES_IN, PEEK_EYES_IN + 0.12)
        const leave = THREE.MathUtils.smoothstep(peekTime, PEEK_LEAVE, ENTITY.PEEK_TIME - 0.2)
        eyeMaterial.opacity = fadeIn * (1 - leave)
        glowMaterial.opacity = GLOW_OPACITY * eyeMaterial.opacity
        outerGlowMaterial.opacity = OUTER_GLOW_OPACITY * eyeMaterial.opacity
        const blink = Math.abs(peekTime - PEEK_BLINK) < 0.07 ? 0.1 : 1
        eyes.scale.set(1, blink, 1)
        eyes.position.z = HEAD_DEPTH - 0.3 * (1 - surge) + 0.05 * surge - 0.35 * leave
        // Les doigts agrippent les barreaux en même temps, puis se retirent
        const grip = THREE.MathUtils.smoothstep(peekTime, PEEK_EYES_IN + 0.05, PEEK_EYES_IN + 0.2)
        const release = THREE.MathUtils.smoothstep(peekTime, PEEK_LEAVE - 0.3, PEEK_LEAVE + 0.1)
        fingers.position.z = -0.12 * (1 - grip * (1 - release))
        fingers.visible = grip * (1 - release) > 0.02
      } else {
        silhouette.position.set(0, HIDDEN_Y, 0)
      }
    }

    // Sons : rampement (selon sa vitesse), grille secouée, respiration
    ductPointAt(entity.s, point)
    const crawl = hear(camera, point.x, DUCT_CENTER_Y, point.z)
    // On ne l'entend ramper que lorsqu'elle accourt vers un bruit : immobile
    // ou accroupi, le joueur n'entend que la salle (gouttes)
    const crawlLevel = entity.speed > 0 && entity.phase === 'hunt' ? 1 : 0
    setVentCrawl(crawl.volume * crawlLevel, crawl.pan)
    const grille = entity.grille
    if (grille && rattling > 0) {
      const sound = hear(camera, grille.x, grille.y, grille.z)
      setVentRattle(0.8 * sound.volume, sound.pan)
    } else {
      setVentRattle(0, 0)
    }
    if (shownGrille && peekTime > PEEK_EYES_IN - 0.2 && peekTime < PEEK_LEAVE + 0.4) {
      const sound = hear(camera, shownGrille.x, shownGrille.y, shownGrille.z, 10)
      setEntityBreath(sound.volume, sound.pan)
    } else {
      setEntityBreath(0, 0)
    }
  })

  return (
    <>
      {B1_GRILLES.map((grille, i) => {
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
            <mesh
              material={darkMaterial}
              position={[grille.x - grille.normal.x * back, DUCT_CENTER_Y, grille.z - grille.normal.z * back]}
              rotation={[0, yaw, 0]}
            >
              <boxGeometry args={[1.6, DUCT_TOP_Y - DUCT_BOTTOM_Y - 0.04, DUCT_DEPTH - 0.03]} />
            </mesh>
          </group>
        )
      })}
      <Silhouette groupRef={silhouetteRef} eyesRef={eyesRef} fingersRef={fingersRef} />
    </>
  )
}

function startRetreat() {
  // À l'autre bout du conduit, et calmée pour un moment
  entity.targetS = entity.s + DUCT_LOOP_LENGTH / 2
  entity.agitation = Math.min(entity.agitation, 0.15)
  entity.cooldown = ENTITY.COOLDOWN
  setEntityPhase('retreat')
}
