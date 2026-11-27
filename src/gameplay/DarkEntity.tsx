import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { FLOOR_Y, ROOM_HEIGHT } from '../scene/dimensions'
import { ModelBoundary } from '../scene/ModelBoundary'
import { castCameraRay } from '../scene/colliders'
import { MAZE_COLS, MAZE_ROWS } from '../scene/zoneConfig'
import { cellCenter, isOpen } from './mazeConfig'
import { getMaze } from './mazeState'
import { isCrouchPassage } from './mazePipes'
import { DARK_ZONES } from '../flashlight/darkZones'
import { playerPosition } from '../player/playerState'
import { getLookState } from '../input/lookInput'
import { getRemoteState } from '../network/remotePlayerState'
import { playEntityStep, setHeartbeat } from '../audio/soundManager'
import { registerRoomDebug } from '../debug/debugKeys'
import { getDeathPhase, getPhaseElapsed, isPlayerDead, triggerDeath } from '../death/deathState'
import { isDarkZoneAt } from '../flashlight/darkZones'
import { debugSetBattery, isFlashlightOn, setFlashlightOverride } from '../flashlight/flashlightState'
import { localBeam, remoteBeam } from '../flashlight/chestFlashlight'
import { BEAM_ANGLE, BEAM_DISTANCE } from '../flashlight/flashlightConfig'

// L'ENTITÉ DU NOIR (niveau -2), modèle « Bacteria » (Roman Trace, CC BY,
// voir CREDITS.md). Deux comportements :
//
// 1. APPARITIONS : quand le faisceau de la lampe éclaire un croisement au
//    loin, elle le traverse en courant d'un couloir à l'autre (entre et sort
//    du champ en une fraction de seconde). Sans danger ; propre à chaque
//    joueur (rien n'est envoyé à l'autre : c'est une peur, pas un état).
//
// 2. ATTAQUE : seulement dans le NOIR COMPLET, c'est-à-dire sa lampe éteinte
//    (batterie vide) ET hors du faisceau de son allié. Le cœur bat, puis au
//    bout de DARK_GRACE secondes, un screamer : commandes bloquées, le
//    regard se tourne vers le plus long couloir libre, la lampe se rallume
//    et elle fonce sur lui depuis le fond ; arrivée, elle crie et plonge sur
//    lui, puis le noir (même écran de mort que partout). Le joueur peut
//    entrer dans le noir sans lampe : la mort vient alors d'elle-même.
//
// Le modèle n'a ni squelette ni animation : des pièces rigides (tête, cou,
// bras, jambes). On l'anime en code en tournant les bras autour des épaules
// et la tête autour du cou.

const MODEL_PATH = '/models/monster/bacteria.glb'
// Taille dans le jeu (le modèle fait 6 m) : elle se tient voûtée sous le
// plafond de 3 m
const MODEL_HEIGHT = 2.75
// Rangée sous le sol (toujours dessinée : shader compilé au chargement)
const HIDDEN_Y = -50

// --- Apparitions -----------------------------------------------------------------
// Distance (m) à laquelle un croisement éclairé peut la montrer
const DASH_MIN_DISTANCE = 6
const DASH_MAX_DISTANCE = 19
// Chance par seconde de la voir quand un croisement est éclairé, et délai
// entre deux apparitions (aléatoire entre les deux valeurs)
const DASH_CHANCE_PER_SECOND = 0.7
const DASH_COOLDOWN = [12, 30] as const
// Vitesse de course (m/s) et distance parcourue de part et d'autre du
// croisement (elle part et finit cachée dans les cases voisines)
const DASH_SPEED = 11
const DASH_HALF_LENGTH = 3.6

// --- Attaque dans le noir ---------------------------------------------------------
const DARK_GRACE = 3
// Screamer (s depuis le début de la mort ; commandes bloquées à 0,6 s) : la
// lampe se rallume à CHARGE_AT et elle fonce depuis le fond du couloir le
// plus long (jusqu'à CHARGE_MAX_DISTANCE), en CHARGE_DURATION ; arrivée à
// REVEAL_DISTANCE, elle crie et plonge jusqu'à LUNGE_DISTANCE, le noir
// tombe peu après
const CHARGE_AT = 0.75
const CHARGE_DURATION = 0.6
const CHARGE_MAX_DISTANCE = 13
const REVEAL_TIME = CHARGE_AT + CHARGE_DURATION
const ATTACK_AFTER = 0.15
const BLACKOUT_AFTER = 0.45
const CHARGE_LAMP = 0.8
// Longueur d'une foulée pendant la charge (bond du corps + bruit de pas)
const CHARGE_STRIDE = 1.6
// Distance du cri (plus loin que le monstre des néons : elle est bien plus
// grande), puis de la fin de l'attaque, où elle se jette sur lui
const REVEAL_DISTANCE = 2.2
const LUNGE_DISTANCE = 1.1
// Pas pendant la traversée d'un croisement (nombre sur toute la traversée)
const DASH_STEPS = 6

// --- État ---------------------------------------------------------------------------
// Un croisement : une case du labyrinthe qu'elle traverse en courant, le
// long de `axis` (perpendiculaire au regard du joueur)
type Crossing = { x: number; z: number; axis: 'x' | 'z' }
const crossing: Crossing = { x: 0, z: 0, axis: 'x' }
const CEILING_Y = FLOOR_Y + ROOM_HEIGHT

type Dash = { from: THREE.Vector3; to: THREE.Vector3; startedAt: number; duration: number; lastStep: number }
let dash: Dash | null = null
let cooldown = 3
let forceNextDash = false
// Mode tournage (trailer) : `manual` = aucune apparition au hasard et pas
// d'attaque dans le noir (le cœur bat quand même) ; les traversées sont
// lancées par le scénario (trailerDash)
export const DARK_ENTITY_TRAILER = { manual: false }
export function trailerDash(x: number, z: number, axis: 'x' | 'z', side: 1 | -1) {
  crossing.x = x
  crossing.z = z
  crossing.axis = axis
  startDash(crossing, side)
}
// Développement : pose fixe pour régler le modèle (window.__darkEntityPose)
let debugPose: { x: number; z: number; yaw: number; arms?: number; lean?: number } | null = null
if (import.meta.env.DEV) {
  Object.assign(window, {
    __darkEntityPose: (pose: typeof debugPose) => {
      debugPose = pose
    },
  })
}

// Mort en cours : point de départ et direction (vers le monstre)
// lookY : hauteur visée par le regard forcé, à la distance du cri
// (DeathDirector vise ce point) ; elle suit sa tête : presque à
// l'horizontale quand elle est loin, de plus en plus haut à mesure qu'elle
// approche. lastStep : numéro du dernier pas joué
const death = { origin: new THREE.Vector3(), dir: new THREE.Vector3(), free: 8, lookY: 0, lastStep: -1 }
const headPosition = new THREE.Vector3()

const eye = new THREE.Vector3()
const toPoint = new THREE.Vector3()
const target = new THREE.Vector3()

// Ligne de vue libre entre deux points (pas de mur entre les deux)
function clearLine(from: THREE.Vector3, to: THREE.Vector3) {
  return castCameraRay(from, to, 0.02, FLOOR_Y, CEILING_Y) > 0.97
}

// Case du labyrinthe actuellement éclairée par sa lampe, où elle peut
// traverser : ouverte des deux côtés, perpendiculairement au regard (le
// joueur regarde le long d'un couloir : elle coupe ce couloir au loin)
function litCrossing(): Crossing | null {
  if (!isFlashlightOn()) return null
  eye.copy(localBeam.lens)
  const maze = getMaze()
  // Regard plutôt le long de X ou de Z : elle court le long de l'autre axe
  const axis = Math.abs(localBeam.dir.x) > Math.abs(localBeam.dir.z) ? 'z' : 'x'
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      const [d1, d2] = axis === 'x' ? (['e', 'w'] as const) : (['n', 's'] as const)
      // Ouverte des deux côtés, et pas à travers un faisceau de tuyaux
      const across = isOpen(maze, c, r, d1) && isOpen(maze, c, r, d2) && !isCrouchPassage(maze, c, r, d1) && !isCrouchPassage(maze, c, r, d2)
      if (!across) continue
      const center = cellCenter(c, r)
      target.set(center.x, FLOOR_Y + 1.3, center.z)
      toPoint.subVectors(target, eye)
      const distance = toPoint.length()
      if (distance < DASH_MIN_DISTANCE || distance > DASH_MAX_DISTANCE) continue
      if (toPoint.normalize().angleTo(localBeam.dir) > BEAM_ANGLE * 0.9) continue
      if (!clearLine(eye, target)) continue
      crossing.x = center.x
      crossing.z = center.z
      crossing.axis = axis
      return crossing
    }
  }
  return null
}

function startDash(crossing: Crossing, forcedSide?: 1 | -1) {
  const side = forcedSide ?? (Math.random() < 0.5 ? -1 : 1)
  const dx = crossing.axis === 'x' ? side * DASH_HALF_LENGTH : 0
  const dz = crossing.axis === 'z' ? side * DASH_HALF_LENGTH : 0
  dash = {
    from: new THREE.Vector3(crossing.x - dx, FLOOR_Y, crossing.z - dz),
    to: new THREE.Vector3(crossing.x + dx, FLOOR_Y, crossing.z + dz),
    startedAt: performance.now() / 1000,
    duration: (2 * DASH_HALF_LENGTH) / DASH_SPEED,
    lastStep: -1,
  }
  cooldown = DASH_COOLDOWN[0] + Math.random() * (DASH_COOLDOWN[1] - DASH_COOLDOWN[0])
}

// Le joueur local est-il éclairé par la lampe de son allié ?
function litByAlly() {
  const beam = getRemoteState()?.beam
  if (!beam || beam.power <= 0.05 || !remoteBeam.placed) return false
  target.copy(playerPosition).y -= 0.5
  toPoint.subVectors(target, remoteBeam.lens)
  const distance = toPoint.length()
  if (distance > BEAM_DISTANCE * 0.75) return false
  if (toPoint.normalize().angleTo(remoteBeam.dir) > BEAM_ANGLE) return false
  return clearLine(remoteBeam.lens, target)
}

// Direction du plus long trajet libre autour du joueur (le regard s'y
// tourne : on la voit arriver de loin), en préférant de peu son regard
// actuel à égalité
const SCAN_DIRECTIONS = 24
function farthestDirection(origin: THREE.Vector3, currentYaw: number) {
  let bestYaw = currentYaw
  let bestScore = -Infinity
  let bestFree = 0
  for (let i = 0; i < SCAN_DIRECTIONS; i++) {
    const offset = (i / SCAN_DIRECTIONS) * Math.PI * 2
    const yaw = currentYaw + offset
    target.set(origin.x - Math.sin(yaw) * CHARGE_MAX_DISTANCE, origin.y, origin.z - Math.cos(yaw) * CHARGE_MAX_DISTANCE)
    const free = CHARGE_MAX_DISTANCE * castCameraRay(origin, target, 0.35, FLOOR_Y, CEILING_Y)
    const turn = Math.min(offset, Math.PI * 2 - offset)
    const score = free - turn * 0.3
    if (score > bestScore) {
      bestScore = score
      bestYaw = yaw
      bestFree = free
    }
  }
  return { yaw: bestYaw, free: bestFree }
}

// Mort dans le noir : elle fonce depuis le fond du plus long couloir libre
function catchInDarkness() {
  triggerDeath({
    place: () => {
      death.origin.copy(playerPosition)
      const { yaw, free } = farthestDirection(death.origin, getLookState().yaw)
      death.dir.set(-Math.sin(yaw), 0, -Math.cos(yaw))
      death.free = free
      const distance = Math.min(REVEAL_DISTANCE, death.free)
      death.lookY = death.origin.y
      death.lastStep = -1
      return {
        monsterX: death.origin.x + death.dir.x * distance,
        monsterZ: death.origin.z + death.dir.z * distance,
        floorY: FLOOR_Y,
        get lookY() {
          return death.lookY
        },
        hideMonster: true,
        revealAt: REVEAL_TIME,
        attackAfter: ATTACK_AFTER,
        blackoutAfter: BLACKOUT_AFTER,
        // Pas de respiration : on n'entend que ses pas qui arrivent
        breathing: false,
        onEnd: () => setFlashlightOverride(null),
      }
    },
  })
}

// --- Modèle ---------------------------------------------------------------------------
const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.42, metalness: 0.05 })

type Parts = {
  root: THREE.Object3D
  head: THREE.Object3D | null
  leftArm: THREE.Object3D | null
  rightArm: THREE.Object3D | null
  base: Map<THREE.Object3D, THREE.Quaternion>
  // Axe gauche-droite de la créature, exprimé dans le repère des pièces
  // (leur parent, le RootNode du fichier) : bras et tête tournent autour.
  // Angle négatif = vers l'avant (vérifié de profil)
  lateral: THREE.Vector3
}

const swing = new THREE.Quaternion()

function rotatePart(parts: Parts, part: THREE.Object3D | null, axis: THREE.Vector3, angle: number) {
  if (!part) return
  const base = parts.base.get(part)
  if (!base) return
  swing.setFromAxisAngle(axis, angle)
  part.quaternion.copy(swing).multiply(base)
}

// Dans le fichier, la créature regarde déjà vers +Z et ses bras s'écartent
// le long de X (vérifié à l'œil, sous la lampe) : aucune rotation à ajouter

function useBacteria() {
  const { scene } = useGLTF(MODEL_PATH)
  return useMemo(() => {
    const clone = scene.clone(true)
    // Le fichier contient une caméra et un point vide : inutiles
    ;['Camera', 'Point'].forEach((name) => clone.getObjectByName(name)?.removeFromParent())
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (mesh.isMesh) mesh.material = bodyMaterial
    })
    // Taille voulue, pieds à y = 0, centré
    const box = new THREE.Box3().setFromObject(clone)
    const size = box.getSize(new THREE.Vector3())
    const scale = MODEL_HEIGHT / size.y
    const center = box.getCenter(new THREE.Vector3())
    const holder = new THREE.Group()
    clone.scale.multiplyScalar(scale)
    clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
    holder.add(clone)

    // Axe X du modèle (gauche-droite) vu depuis le RootNode (les fichiers
    // Sketchfab empilent des rotations : on le calcule plutôt que le deviner)
    const rootNode = clone.getObjectByName('RootNode') ?? clone
    clone.updateWorldMatrix(true, true)
    const rootQuat = rootNode.getWorldQuaternion(new THREE.Quaternion()).invert()
    const lateral = new THREE.Vector3(1, 0, 0).applyQuaternion(rootQuat).normalize()

    const find = (name: string) => clone.getObjectByName(name) ?? null
    const parts: Parts = {
      root: holder,
      head: find('Head'),
      leftArm: find('LeftArm'),
      rightArm: find('RightArm'),
      base: new Map(),
      lateral,
    }
    ;[parts.head, parts.leftArm, parts.rightArm].forEach((part) => part && parts.base.set(part, part.quaternion.clone()))
    return parts
  }, [scene])
}

function BacteriaBody() {
  const groupRef = useRef<THREE.Group>(null)
  const bodyRef = useRef<THREE.Group>(null)
  const parts = useBacteria()

  useFrame(({ clock }, delta) => {
    const group = groupRef.current
    const body = bodyRef.current
    if (!group || !body) return
    const now = performance.now() / 1000
    const time = clock.elapsedTime

    // --- Mort dans le noir : elle fonce sur lui, éclairée, puis le tue
    if (getDeathPhase() === 'jumpscare' && death.dir.lengthSq() > 0) {
      const t = getPhaseElapsed()
      const reveal = Math.min(REVEAL_DISTANCE, death.free)
      const start = Math.max(reveal, death.free - 0.5)
      let distance: number | null = null
      let lamp = 0
      let bob = 0
      if (t >= CHARGE_AT) {
        lamp = CHARGE_LAMP * (Math.random() < 0.95 ? 1 : 0.6)
        // Course (accélère légèrement), puis plongée sur lui après le cri
        const k = Math.min(1, (t - CHARGE_AT) / CHARGE_DURATION)
        const lunge = THREE.MathUtils.smoothstep(t, REVEAL_TIME, REVEAL_TIME + ATTACK_AFTER + BLACKOUT_AFTER)
        distance = start + (reveal - start) * k * k * 0.3 + (reveal - start) * k * 0.7
        distance += (Math.min(LUNGE_DISTANCE, reveal) - reveal) * lunge
        const run = 1 - lunge
        const walked = (start - distance) / CHARGE_STRIDE
        const step = Math.floor(walked)
        bob = Math.abs(Math.sin(walked * Math.PI)) * 0.09 * run
        if (k < 1 && step !== death.lastStep) {
          death.lastStep = step
          playEntityStep(0.5 + 0.5 * k)
        }
        const swingArm = Math.sin(walked * Math.PI) * 0.9 * run
        rotatePart(parts, parts.leftArm, parts.lateral, swingArm - 1.6 * lunge)
        rotatePart(parts, parts.rightArm, parts.lateral, -swingArm - 1.6 * lunge)
        rotatePart(parts, parts.head, parts.lateral, -0.25 - 0.6 * lunge + 0.1 * Math.sin(time * 40) * lunge)
        body.rotation.x = 0.4 * run + 0.35 * lunge
        body.rotation.z = 0
      }
      setFlashlightOverride(lamp)
      if (distance === null) {
        group.position.set(0, HIDDEN_Y, 0)
      } else {
        group.position.set(death.origin.x + death.dir.x * distance, FLOOR_Y + bob, death.origin.z + death.dir.z * distance)
        // Face au joueur
        group.rotation.y = Math.atan2(-death.dir.x, -death.dir.z)
      }
      // Regard : sur sa tête (ramenée à la distance du cri, le point que vise
      // DeathDirector) ; à l'horizontale tant qu'elle n'est pas là
      let lookTarget = death.origin.y
      if (distance !== null && parts.head) {
        parts.head.getWorldPosition(headPosition)
        const along = Math.max(
          0.35,
          (headPosition.x - death.origin.x) * death.dir.x + (headPosition.z - death.origin.z) * death.dir.z,
        )
        lookTarget = death.origin.y + ((headPosition.y - death.origin.y) * reveal) / along
      }
      death.lookY = THREE.MathUtils.damp(death.lookY, lookTarget, 8, Math.min(delta, 0.1))
      return
    }
    body.rotation.z = 0

    if (debugPose) {
      group.position.set(debugPose.x, FLOOR_Y, debugPose.z)
      group.rotation.y = debugPose.yaw
      body.rotation.x = debugPose.lean ?? 0
      rotatePart(parts, parts.leftArm, parts.lateral, debugPose.arms ?? 0)
      rotatePart(parts, parts.rightArm, parts.lateral, debugPose.arms ?? 0)
      rotatePart(parts, parts.head, parts.lateral, 0)
      return
    }

    // --- Apparition : traversée en courant
    if (dash) {
      const k = (now - dash.startedAt) / dash.duration
      if (k >= 1) {
        dash = null
      } else {
        group.position.lerpVectors(dash.from, dash.to, k)
        // Pas lourds et rapides, plus forts quand elle est proche
        const step = Math.floor(k * DASH_STEPS)
        if (step !== dash.lastStep) {
          dash.lastStep = step
          const d = group.position.distanceTo(playerPosition)
          playEntityStep(0.9 * THREE.MathUtils.clamp(1 - d / 24, 0, 1))
        }
        // Course : buste penché, petits bonds, bras qui battent
        group.position.y += Math.abs(Math.sin(k * Math.PI * 5)) * 0.08
        toPoint.subVectors(dash.to, dash.from)
        group.rotation.y = Math.atan2(toPoint.x, toPoint.z)
        body.rotation.x = 0.45
        const arm = Math.sin(k * Math.PI * 5) * 0.9
        rotatePart(parts, parts.leftArm, parts.lateral, arm)
        rotatePart(parts, parts.rightArm, parts.lateral, -arm)
        rotatePart(parts, parts.head, parts.lateral, -0.25)
        return
      }
    }
    group.position.set(0, HIDDEN_Y, 0)
  })

  return (
    <group ref={groupRef} position={[0, HIDDEN_Y, 0]}>
      <group ref={bodyRef}>
        <primitive object={parts.root} />
      </group>
    </group>
  )
}

// --- Logique ----------------------------------------------------------------------------
function DarkEntityLogic() {
  const darkTime = useRef(0)
  const wasDead = useRef(false)

  useEffect(() => () => setHeartbeat(false, 'minus2-dark'), [])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1)
    const dead = isPlayerDead()
    if (wasDead.current && !dead) {
      // Réapparu : on oublie la mort précédente
      death.dir.set(0, 0, 0)
      setFlashlightOverride(null)
    }
    wasDead.current = dead
    const inDarkZone = isDarkZoneAt(playerPosition.x, playerPosition.z)

    // Apparitions
    cooldown = Math.max(0, cooldown - delta)
    if (!dash && !dead && inDarkZone && !DARK_ENTITY_TRAILER.manual && (cooldown === 0 || forceNextDash)) {
      const crossing = litCrossing()
      if (crossing && (forceNextDash || Math.random() < DASH_CHANCE_PER_SECOND * delta)) {
        forceNextDash = false
        startDash(crossing)
      }
    }

    // Noir complet : sa lampe éteinte et hors du faisceau de l'allié
    const inDarkness = inDarkZone && !dead && !isFlashlightOn() && !litByAlly()
    darkTime.current = inDarkness ? darkTime.current + delta : 0
    setHeartbeat(inDarkness, 'minus2-dark')
    if (darkTime.current > DARK_GRACE && !DARK_ENTITY_TRAILER.manual) {
      darkTime.current = 0
      setHeartbeat(false, 'minus2-dark')
      catchInDarkness()
    }
  })
  return null
}

export function DarkEntity() {
  return (
    <>
      <DarkEntityLogic />
      <ModelBoundary name={MODEL_PATH}>
        <BacteriaBody />
      </ModelBoundary>
    </>
  )
}

// Debug (zones noires) : A = elle traverse au prochain croisement éclairé,
// B = batterie vide (le noir, puis l'attaque)
const DARK_DEBUG_ZONES = DARK_ZONES
registerRoomDebug(DARK_DEBUG_ZONES, 'A', 'Entité : traverse au prochain croisement éclairé', () => {
  forceNextDash = true
})
registerRoomDebug(DARK_DEBUG_ZONES, 'B', 'Batterie vide : le noir, puis l’attaque', () => debugSetBattery(0))

