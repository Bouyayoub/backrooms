import * as THREE from 'three'
import type { ActorPose, MonsterPose } from './TrailerActors'
import type { LoadingPhase } from '../loading/loadingState'
import { actorScript, cameraKeys, smoothstep, yawToward, type CameraPose, type Vec3 } from './trailerPaths'
import { FLOOR_Y } from '../scene/dimensions'
import { MINUS1_OFFSET } from '../scene/zoneConfig'
import { sampleScriptedPath, type ScriptedPoint } from '../player/playerState'
import { SWIM_WATERLINE } from '../player/locomotionConfig'
import { sampleWalkway } from '../scene/CurvedWalkway'
import { A1_WALKWAY } from '../scene/PoolRoomA1'
import { A3_HIT_TIME, buildPipeRide, insideCamera } from '../scene/PoolRoomA3'
import { F_PROPELLER_TRAILER } from '../scene/PoolRoomF'
import { spawnWaterRipple } from '../scene/WaterRipples'
import { trailerPlaceCabin, debugUnlockElevator } from '../gameplay/elevatorState'
import { getA2Level, setLocalFill } from '../gameplay/a2State'
import { A3_PIPES, A3_PIPE_MOUTH_Z } from '../gameplay/a3Config'
import { hitA3Flap } from '../gameplay/a3State'
import { b1Entity } from '../gameplay/b1EntityState'
import { b2Entity } from '../gameplay/b2EntityState'
import { B1_DUCT } from '../gameplay/b1Config'
import { B2_DUCT, B2_EDGES, edgeLength, VALVE_PULSE } from '../gameplay/b2Config'
import { getB2Float, toggleGhostGates } from '../gameplay/b2State'
import { debugAlmostSolve, debugSetLayout, turnMirror } from '../gameplay/b3State'
import { cutFPropeller, getFLevel, trailerSetFLevel } from '../gameplay/fState'
import { F_START_LEVEL, F_THRESHOLD_LEVEL } from '../gameplay/fConfig'
import { WATER_SHADOWS, fShadow } from '../gameplay/waterShadows'
import type { ShadowPhase } from '../gameplay/shadowState'
import { finishDeath, trailerTriggerDeath } from '../death/deathState'
import { playWaterStep } from '../audio/soundManager'

// LE SCÉNARIO DU TRAILER (devlog #3, niveau -1) : une suite de shots, joués
// dans l'ordre. Chaque shot décrit, en fonction de son temps local t
// (secondes) :
// - la caméra, les deux personnages (A = "le joueur", B = le coéquipier) et
//   éventuellement le monstre ;
// - des événements ponctuels (cues) et une mise à jour à chaque image
//   (frame) qui actionnent les VRAIES mécaniques du jeu ;
// - les textes, coupes au noir et fondus de la surimpression.
// 16 s, plans courts : les textes qui couvrent plusieurs plans sont sur la
// piste globale CAPTIONS (temps du trailer).

export type Cue = { at: number; run: () => void }

export type Shot = {
  name: string
  duration: number
  fadeIn?: number
  fadeOut?: number
  blackFrom?: number // coupe au noir sec à partir de cet instant
  blacks?: [number, number][] // coupes au noir brèves (rafale)
  black?: boolean // carton sur fond noir
  enter?: () => Cue[] | void // appelé une fois au début du shot
  cues?: Cue[]
  frame?: (t: number) => void // appelé à chaque image
  a?: (t: number) => ActorPose | null
  b?: (t: number) => ActorPose | null
  monster?: (t: number) => MonsterPose | null
  camera: (t: number) => CameraPose
  caption?: { text: string; from: number; to: number }
  card?: { overline?: string; title: string; lines?: string[]; from: number; to: number }
  flashes?: number[]
  // Copie de l'écran de chargement par-dessus l'image (ratio = avancement)
  loading?: (t: number) => { phase: LoadingPhase; ratio: number; opacity: number } | null
}

// Textes sur le temps global du trailer (fondus courts : plans rapides)
export const CAPTIONS: { text: string; from: number; to: number; fade?: number }[] = []

const M1 = MINUS1_OFFSET.x
const WALK = 1.6

// Sons coupés pendant une mise en place : absents de la bande-son (voir
// tools/trailer/trailer-shim.js)
function muted(run: () => void) {
  const w = window as unknown as { __trailerMute?: boolean }
  w.__trailerMute = true
  run()
  w.__trailerMute = false
}

// --- Trajets scriptés du jeu, rejoués par un acteur ----------------------------------
// `seenByOwner` : vu par son propre joueur (jamais caché dans le tuyau)
function scriptedActor(points: ScriptedPoint[], duration: number, offset: number, seenByOwner = false) {
  const out: ScriptedPoint = { x: 0, z: 0, feetY: 0 }
  return (t: number): ActorPose => {
    const index = sampleScriptedPath(points, duration, t + offset, out)
    let segment = points[index].segment
    for (let i = index; !segment && i > 0; i--) segment = points[i - 1].segment
    return {
      x: out.x,
      z: out.z,
      y: out.feetY,
      yaw: segment?.facingYaw ?? 0,
      anim: segment?.animation ?? 'idle',
      timeScale: segment?.animationTimeScale,
      hidden: seenByOwner ? false : segment?.hidden,
    }
  }
}

// --- A1 : la passerelle courbe -----------------------------------------------------------
const WALKWAY = sampleWalkway(A1_WALKWAY)
function walkwayAt(distance: number) {
  let i = 0
  while (i < WALKWAY.length - 2 && WALKWAY[i + 1].distance < distance) i++
  const a = WALKWAY[i]
  const b = WALKWAY[i + 1]
  const k = Math.min(1, Math.max(0, (distance - a.distance) / Math.max(1e-6, b.distance - a.distance)))
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, nx: a.nx, nz: a.nz, tx: b.x - a.x, tz: b.z - a.z }
}
const A1_FROM = 5.2 // distance le long de la passerelle au début du plan

// --- A3 : les deux glissades --------------------------------------------------------------
const PIPE_A = A3_PIPES[0]
const PIPE_B = A3_PIPES[1]
const rideA = buildPipeRide(PIPE_A, { x: PIPE_A.x, z: A3_PIPE_MOUTH_Z + 0.8, feetY: FLOOR_Y })
const rideB = buildPipeRide(PIPE_B, { x: PIPE_B.x, z: A3_PIPE_MOUTH_Z + 0.8, feetY: FLOOR_Y })
// Instants de la glissade montrés dans chaque plan
const RIDE_INSIDE_FROM = 1.45
const RIDE_EXIT_FROM = 3.15
const insideA = insideCamera(PIPE_A)

// --- B1 / B2 : les grilles ------------------------------------------------------------------
const B1_GRILLE = B1_DUCT.grilles[3]
const B2_GRILLE = B2_DUCT.grilles[3]
const B1_FLOOR = FLOOR_Y - 0.3
const B1_WATER = FLOOR_Y - 0.05
const B2_VICTIM = { x: 176.3, z: -1.6 }

// --- Ombres : toutes pilotées par le scénario --------------------------------------------
function puppetShadow(shadow: (typeof WATER_SHADOWS)[number], place: (() => { x: number; z: number; heading: number; speed: number; phase: ShadowPhase }) | null) {
  shadow.puppet = () => {
    if (!place) {
      shadow.speed = 0
      shadow.trailerSetPhase('dormant')
      return
    }
    const pose = place()
    shadow.x = pose.x
    shadow.z = pose.z
    shadow.heading = pose.heading
    shadow.speed = pose.speed
    shadow.trailerSetPhase(pose.phase)
  }
}

// Ombre qui file en ligne droite de `from` à `to` pendant `duration`
function shadowRun(from: { x: number; z: number }, to: { x: number; z: number }, start: () => number, duration: number, phase: ShadowPhase) {
  const heading = Math.atan2(to.x - from.x, to.z - from.z)
  const speed = Math.hypot(to.x - from.x, to.z - from.z) / duration
  return () => {
    const k = Math.min(1, Math.max(0, (performance.now() / 1000 - start()) / duration))
    return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, heading, speed, phase }
  }
}

// Instant (horloge du jeu) du début d'un shot, noté à son entrée
const shotClock: Record<string, number> = {}
const now = () => performance.now() / 1000
const since = (name: string) => () => shotClock[name] ?? now()

// --- Rafale : 6 plans très courts séparés par des coupes au noir ---------------------------
const BURST = 0.38
const BURST_CUT = 0.05
const burstIndex = (t: number) => Math.min(5, Math.floor(t / BURST))
const burstLocal = (t: number) => t - burstIndex(t) * BURST

// F : nageur de l'Ombre qui charge (plan 2) et du plan de la noyade
const F_SWIMMER = { x: 196.0, z: 20.6 }
const swimFeet = (level: number) => level - SWIM_WATERLINE

const look = (from: Vec3, to: Vec3, fov: number): CameraPose => ({ pos: from, look: to, fov })

// Plans du tunnel sans personnage : A (le joueur pour le jeu) attend caché
// sur le quai au-dessus, pour que l'hélice ne l'aspire pas
const TUNNEL_STANDIN: ActorPose = { x: 200, z: 23, y: FLOOR_Y, yaw: 0, anim: 'idle', hidden: true }

export const SHOTS: Shot[] = [
  // 1. Les portes de l'ascenseur s'ouvrent sur le niveau -1 (vu du hub)
  {
    name: 'ascenseur',
    duration: 1.2,
    enter: () => {
      muted(() => {
        trailerPlaceCabin(-1)
        debugSetLayout(0)
        WATER_SHADOWS.forEach((shadow) => puppetShadow(shadow, null))
        trailerSetFLevel(F_START_LEVEL)
      })
    },
    cues: [{ at: 0.1, run: debugUnlockElevator }],
    a: actorScript({ x: M1 + 0.5, z: -10.2, yaw: Math.PI }, [{ wait: 0.55 }, { to: [M1 + 0.6, -8.2], speed: WALK, anim: 'walk' }]),
    b: actorScript({ x: M1 - 0.5, z: -10.25, yaw: Math.PI }, [{ wait: 0.7 }, { to: [M1 - 0.55, -8.5], speed: WALK, anim: 'walk' }]),
    camera: cameraKeys([
      { t: 0, pos: [M1 + 0.2, -0.25, -4.6], look: [M1, -0.3, -10], fov: 50 },
      { t: 1.2, pos: [M1 + 0.15, -0.3, -5.1], look: [M1, -0.3, -10], fov: 52 },
    ]),
  },

  // 2. A1 : A traverse la passerelle courbe, caméra au ras de l'eau
  {
    name: 'a1',
    duration: 0.8,
    a: (t) => {
      const p = walkwayAt(A1_FROM + t * WALK)
      return { x: p.x, z: p.z, y: FLOOR_Y, yaw: yawToward(0, 0, p.tx, p.tz), anim: 'walk' }
    },
    camera: (t) => {
      const p = walkwayAt(A1_FROM + t * WALK)
      const q = walkwayAt(A1_FROM + 0.4 + t * WALK)
      // Sur le côté de la passerelle (normale), juste au-dessus de l'eau
      return look([q.x + q.nx * 3.2, FLOOR_Y + 0.15, q.z + q.nz * 3.2], [p.x, FLOOR_Y + 0.75, p.z], 60)
    },
  },

  // 3. A2 : A tient la vanne d'arrivée dans la cabine, B nage dans la cuve
  {
    name: 'a2',
    duration: 0.8,
    enter: () => setLocalFill(true),
    // Pas plus : au-delà, l'eau atteindrait la bouche d'aspiration
    cues: [{ at: 0.4, run: () => setLocalFill(false) }],
    a: () => ({ x: 223.65, z: -3.7, y: FLOOR_Y, yaw: -Math.PI / 2, anim: 'idle' }),
    b: (t) => ({ x: 227.4, z: -5.6 + t * 0.65, y: swimFeet(getA2Level()), yaw: Math.PI, anim: 'swim' }),
    camera: cameraKeys([
      { t: 0, pos: [231.2, 1.6, -7.6], look: [225.6, -2.3, -3.6], fov: 60 },
      { t: 0.8, pos: [231.0, 1.5, -7.3], look: [225.6, -2.35, -3.5], fov: 59 },
    ]),
  },

  // 4. A3 : dans le tuyau, caméra de face pendant la glissade
  {
    name: 'tuyau',
    duration: 0.7,
    a: scriptedActor(rideA.points, rideA.duration, RIDE_INSIDE_FROM, true),
    camera: (t) => {
      const a = SHOTS[3].a!(t)!
      const out = new THREE.Vector3()
      insideA.place(a.x, a.y!, a.z, out)
      return look([out.x, out.y, out.z], [a.x, a.y! + insideA.height, a.z], 62)
    },
  },

  // 5. A3 : les deux sortent des tuyaux au même instant, voyant vert
  {
    name: 'sortie-tuyaux',
    duration: 0.7,
    cues: [
      {
        at: A3_HIT_TIME - RIDE_EXIT_FROM,
        run: () => {
          hitA3Flap(0)
          hitA3Flap(1)
        },
      },
    ],
    a: scriptedActor(rideA.points, rideA.duration, RIDE_EXIT_FROM),
    b: scriptedActor(rideB.points, rideB.duration, RIDE_EXIT_FROM - 0.03),
    camera: cameraKeys([
      { t: 0, pos: [237, -3.05, -3.9], look: [237, -3.75, -8.6], fov: 68 },
      { t: 0.7, pos: [237, -3.1, -4.3], look: [237, -3.7, -8.6], fov: 66 },
    ]),
  },

  // 6. B1 : des pieds pataugent, les ronds s'élargissent
  {
    name: 'b1-pieds',
    duration: 0.7,
    cues: [0.05, 0.45].map((at, i) => ({
      at,
      run: () => {
        const x = 189.3 - (at + 0.1) * 1.1
        const z = i % 2 ? 0.12 : -0.12
        spawnWaterRipple(x, B1_WATER, z, 0.6, 1, 4)
        playWaterStep(0.9)
      },
    })),
    a: (t) => ({ x: 189.3 - t * 1.1, z: 0, y: B1_FLOOR, yaw: Math.PI / 2, anim: 'walk', timeScale: 0.75 }),
    camera: cameraKeys([
      { t: 0, pos: [187.1, B1_WATER + 0.12, 0.55], look: [189.0, B1_FLOOR + 0.25, 0], fov: 50 },
      { t: 0.7, pos: [187.0, B1_WATER + 0.11, 0.5], look: [188.4, B1_FLOOR + 0.2, 0], fov: 48 },
    ]),
  },

  // 7. B1 : une grille du conduit se met à trembler
  {
    name: 'grille',
    duration: 0.6,
    enter: () => b1Entity.trailerStage(B1_GRILLE, 'rattle'),
    a: () => ({ x: 188.4, z: 0.1, y: B1_FLOOR, yaw: -Math.PI / 2, anim: 'idle' }),
    camera: cameraKeys([
      { t: 0, pos: [188.6, 2.0, 0.2], look: [B1_GRILLE.x, B1_GRILLE.y, B1_GRILLE.z], fov: 30 },
      { t: 0.6, pos: [188.8, 2.1, 0.3], look: [B1_GRILLE.x, B1_GRILLE.y, B1_GRILLE.z], fov: 28 },
    ]),
  },

  // 8. B1 : les yeux de l'Entité derrière la grille
  {
    name: 'yeux',
    duration: 0.7,
    enter: () => b1Entity.trailerStage(B1_GRILLE, 'peek'),
    // B3 : le dernier miroir tourne (hors champ, sans le son) pour que le
    // capteur s'allume au début du plan 10
    cues: [
      { at: 0.05, run: () => muted(debugAlmostSolve) },
      { at: 0.6, run: () => muted(() => turnMirror(3)) },
    ],
    a: () => ({ x: 188.4, z: 0.1, y: B1_FLOOR, yaw: -Math.PI / 2, anim: 'idle' }),
    camera: cameraKeys([
      { t: 0, pos: [189.5, 2.65, 0.75], look: [B1_GRILLE.x, B1_GRILLE.y - 0.05, B1_GRILLE.z], fov: 34 },
      { t: 0.7, pos: [189.75, 2.75, 0.85], look: [B1_GRILLE.x, B1_GRILLE.y - 0.05, B1_GRILLE.z], fov: 32 },
    ]),
  },

  // 9. B2 : le flotteur passe l'écluse pendant que B tient le levier
  {
    name: 'b2',
    duration: 0.8,
    enter: () => {
      const float = getB2Float()
      float.edge = 'p1'
      float.s = edgeLength(B2_EDGES.p1) - 0.45
      float.speed = 0.9
      float.pulses[0] = VALVE_PULSE
      float.pulses[1] = VALVE_PULSE
      float.gateTurn[0] = 1
      toggleGhostGates()
    },
    a: () => ({ x: 172.2, z: -6.6, y: FLOOR_Y + 0.1, yaw: Math.PI, anim: 'idle' }),
    b: () => ({ x: 176.2, z: -3.8, y: FLOOR_Y - 0.3, yaw: Math.PI / 2, anim: 'pulllever' }),
    camera: cameraKeys([
      { t: 0, pos: [177.0, -0.1, -0.4], look: [174.3, -1.6, -3.3], fov: 56 },
      { t: 0.8, pos: [176.8, -0.15, -0.7], look: [174.0, -1.6, -3.3], fov: 55 },
    ]),
  },

  // 10. B3 : le laser rebondit sur les miroirs, le capteur s'allume
  {
    name: 'b3',
    duration: 0.7,
    enter: () => {
      // F : l'Ombre est déjà réveillée, hors champ, pour le plan suivant
      puppetShadow(fShadow, () => ({ x: 194, z: 16.5, heading: 2.2, speed: 0, phase: 'approach' }))
    },
    a: () => ({ x: 161.9, z: -1.7, y: FLOOR_Y, yaw: yawToward(161.9, -1.7, 161, -2.5), anim: 'idle' }),
    camera: cameraKeys([
      { t: 0, pos: [163.2, 0.5, 2.3], look: [153.6, -0.3, -2.4], fov: 72 },
      { t: 0.7, pos: [163.0, 0.45, 2.0], look: [153.4, -0.3, -2.5], fov: 70 },
    ]),
  },

  // 11. F : A nage seul, une masse noire passe sous lui (plongée verticale)
  {
    name: 'f-ombre',
    duration: 1.0,
    enter: () => {
      shotClock['f-ombre'] = now()
      puppetShadow(fShadow, shadowRun({ x: 193.4, z: 16.4 }, { x: 200.6, z: 12.6 }, since('f-ombre'), 1.0, 'circle'))
    },
    a: (t) => ({ x: 196.6 + t * 0.5, z: 14.4, y: swimFeet(getFLevel()), yaw: -Math.PI / 2, anim: 'swim' }),
    camera: cameraKeys([
      { t: 0, pos: [196.7, 2.9, 14.45], look: [196.75, -2, 14.4], fov: 64 },
      { t: 1.0, pos: [196.9, 2.75, 14.45], look: [196.95, -2, 14.4], fov: 62 },
    ]),
  },

  // 12. La rafale : grille qui tombe, l'Ombre charge, le Smiler crie,
  // l'écran se fend, le bassin se vide, l'hélice
  {
    name: 'rafale',
    duration: BURST * 6,
    blacks: [1, 2, 3, 4, 5].map((i) => [i * BURST - BURST_CUT, i * BURST] as [number, number]),
    enter: () => {
      shotClock.rafale = now()
      puppetShadow(fShadow, shadowRun({ x: 194.9, z: 15.6 }, { x: 195.8, z: 19.5 }, () => shotClock.rafale + BURST, BURST, 'charge'))
      // B2 : l'Entité (corps du Smiler) tombe du conduit sur B
      b2Entity.trailerStage(B2_GRILLE, 'attack', 'guest', B2_VICTIM)
    },
    cues: [
      {
        // 4e plan : l'écran se fend (noyade), déjà 1,5 s après la prise
        at: 3 * BURST,
        run: () =>
          trailerTriggerDeath(
            {
              lockAt: 0,
              place: () => ({ monsterX: F_SWIMMER.x, monsterZ: F_SWIMMER.z, hideMonster: true, breathing: false, scream: () => {}, revealAt: 1.6, effect: 'drown' }),
            },
            1.5,
          ),
      },
      { at: 4 * BURST - 0.01, run: finishDeath },
      { at: 6 * BURST - 0.02, run: () => puppetShadow(fShadow, null) },
    ],
    frame: (t) => {
      // 5e plan : le bassin se vide en accéléré
      const i = burstIndex(t)
      if (i === 4) trailerSetFLevel(F_START_LEVEL + (F_THRESHOLD_LEVEL - F_START_LEVEL) * smoothstep(burstLocal(t) / (BURST - BURST_CUT)))
      else if (i === 5) trailerSetFLevel(F_THRESHOLD_LEVEL)
    },
    a: (t) => {
      const i = burstIndex(t)
      if (i === 1) return { x: F_SWIMMER.x, z: F_SWIMMER.z, y: swimFeet(getFLevel()), yaw: 0.15, anim: 'treadwater' }
      if (i === 5) return TUNNEL_STANDIN
      return null
    },
    b: () => ({ x: B2_VICTIM.x, z: B2_VICTIM.z, y: FLOOR_Y - 0.3, yaw: yawToward(B2_VICTIM.x, B2_VICTIM.z, B2_GRILLE.x, B2_GRILLE.z), anim: 'idle' }),
    camera: (t) => {
      const i = burstIndex(t)
      const k = burstLocal(t) / BURST
      switch (i) {
        case 0: // la grille tombe
          return look([173.8, 0.9 - k * 0.1, -1.4], [B2_GRILLE.x - 0.3, 2.1 - k * 0.5, B2_GRILLE.z], 50)
        case 1: // l'Ombre charge, vue au ras de l'eau derrière A
          return look([196.9, 1.5, 23.2], [195.2, F_START_LEVEL - 0.2, 16.4], 62)
        case 2: // le Smiler crie, par-dessus l'épaule de B
          return look([175.9, 0.25, -2.65], [176.8, 0.35 + k * 0.05, -0.4], 44 - k * 3)
        case 3: // l'écran se fend : sous l'eau, regard vers la surface
          return look([198.2, F_START_LEVEL - 1.6, 13.2], [198.5, F_START_LEVEL + 2, 14.2], 70)
        case 4: // le bassin se vide
          return look([193.9, -0.6, 9.4], [197.2, -3.9, 13.6], 64)
        default: // l'hélice, gros plan
          return look([200.75, -3.35, 21.7 + k * 0.15], [200, -4.05, 24], 52)
      }
    },
  },

  // 13. Noir et silence (la bande-son est coupée au mixage)
  {
    name: 'noir',
    duration: 0.5,
    black: true,
    enter: () => {
      F_PROPELLER_TRAILER.timeScale = 4
      muted(cutFPropeller)
    },
    a: () => TUNNEL_STANDIN,
    camera: () => look([200, -3.3, 21.6], [200, -4.1, 24], 52),
  },

  // 14. L'hélice s'arrête et descend ; A et B s'enfoncent dans le brouillard
  {
    name: 'brouillard',
    duration: 1.7,
    a: (t) => (t < 0.7 ? TUNNEL_STANDIN : stairsWalker(t - 0.7, 0.45, 0)),
    b: (t) => (t < 0.7 ? null : stairsWalker(t - 0.7, -0.45, 0.12)),
    camera: (t) =>
      t < 0.7
        ? look([200.9, -3.4, 21.5 + t * 0.2], [200, -4.0, 24], 55)
        : look([200, -3.2, 22.4 + (t - 0.7) * 0.4], [200, -4.5, 27], 60),
  },

  // 15. Carton de fin
  {
    name: 'fin',
    duration: 2.8,
    black: true,
    camera: () => look([200, -3.2, 22.8], [200, -4.5, 27], 60),
    card: {
      overline: '— devlog #3 —',
      title: 'BACKROOMS',
      lines: ['Niveau -1 : poolrooms', 'Prochainement : niveau -2'],
      from: 0.15,
      to: 2.8,
    },
  },
]

// A et B descendent l'escalier du tunnel vers le brouillard (x : décalage
// latéral, delay : B part un peu après)
function stairsWalker(t: number, dx: number, delay: number): ActorPose {
  const z = 24.2 + Math.max(0, t - delay) * WALK
  const k = Math.min(1, Math.max(0, (z - 25.2) / 1.6))
  return { x: 200 + dx, z, y: -4.4 + (-5.1 + 4.4) * k, yaw: Math.PI, anim: 'walk' }
}

// Textes (temps global)
function shotStart(name: string) {
  let start = 0
  for (const shot of SHOTS) {
    if (shot.name === name) return start
    start += shot.duration
  }
  return start
}
CAPTIONS.push(
  { text: 'À deux.', from: shotStart('sortie-tuyaux') + 0.05, to: shotStart('b1-pieds'), fade: 0.12 },
  { text: 'Pas un bruit.', from: shotStart('grille') + 0.05, to: shotStart('b2') - 0.02, fade: 0.15 },
  { text: 'Ne restez pas dans l’eau.', from: shotStart('f-ombre') + 0.05, to: shotStart('rafale') - 0.02, fade: 0.15 },
  { text: 'Plus profond.', from: shotStart('brouillard') + 0.2, to: shotStart('fin') - 0.05, fade: 0.2 },
)

export const TRAILER_DURATION = SHOTS.reduce((total, shot) => total + shot.duration, 0)
