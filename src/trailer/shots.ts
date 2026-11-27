import type { ActorPose, MonsterPose } from './TrailerActors'
import type { LoadingPhase } from '../loading/loadingState'
import { actorScript, cameraKeys, smoothstep, type CameraPose, type Vec3 } from './trailerPaths'
import { FLOOR_Y } from '../scene/dimensions'
import { MINUS2_OFFSET } from '../scene/zoneConfig'
import { cellCenter } from '../gameplay/mazeConfig'
import { trailerSetMaze } from '../gameplay/mazeState'
import { takeBatteries } from '../gameplay/mazeBatteries'
import { DARK_ENTITY_TRAILER, trailerDash } from '../gameplay/DarkEntity'
import { addBatteryCharge, debugSetBattery, takeFlashlight } from '../flashlight/flashlightState'
import { BATTERY_PICKUP_CHARGE } from '../flashlight/flashlightConfig'
import { closeViewfinder, openViewfinder, takePhoto } from '../photo/photoState'
import { dispatchSharedEvent } from '../network/sharedEvents'
import { setLook } from '../input/lookInput'
import { playBatteryInsert, playFootstep } from '../audio/soundManager'

// LE SCÉNARIO DU TRAILER (devlog #4, niveau -2) : une suite de shots, joués
// dans l'ordre. Chaque shot décrit, en fonction de son temps local t
// (secondes) :
// - la caméra, les deux personnages (A = "le joueur", B = le coéquipier) et
//   éventuellement le monstre ;
// - des événements ponctuels (cues) et une mise à jour à chaque image
//   (frame) qui actionnent les VRAIES mécaniques du jeu ;
// - les textes, coupes au noir et fondus de la surimpression.
// 20 s, peu de plans, chacun avec une action lisible. Les textes qui
// couvrent plusieurs plans sont sur la piste globale CAPTIONS (temps du
// trailer).
//
// Dans le labyrinthe, la caméra est le plus souvent les yeux de A (pas de
// personnage A) : sa lampe part alors de la caméra, comme en 1re personne.
// La jauge de la lampe n'est affichée que dans les plans qui la demandent
// (hud: true). Jamais montrés : le nounours, la mort dans le noir.

export type Cue = { at: number; run: () => void }

export type Shot = {
  name: string
  duration: number
  fadeIn?: number
  fadeOut?: number
  blackFrom?: number // coupe au noir sec à partir de cet instant
  blacks?: [number, number][] // coupes au noir brèves (rafale)
  black?: boolean // carton sur fond noir
  hud?: boolean // jauge de la lampe torche affichée
  prompt?: boolean // invite d'interaction du jeu (« E  Prendre des piles »)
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

// Labyrinthe imposé (graine choisie pour ses plans : un couloir droit de
// 36 m, un croisement à 13 m au bout d'un long couloir, une impasse avec
// piles et vapeur ; le nounours est dans une impasse qu'aucun plan ne filme)
export const TRAILER_MAZE_SEED = 1033
trailerSetMaze(TRAILER_MAZE_SEED)
// L'entité ne se montre que quand le scénario le décide, et n'attaque pas
DARK_ENTITY_TRAILER.manual = true

const HUB_X = MINUS2_OFFSET.x
const EYE = FLOOR_Y + 1.6
const WALK = 1.5

// Sons coupés pendant une mise en place : absents de la bande-son (voir
// tools/trailer/trailer-shim.js)
function muted(run: () => void) {
  const w = window as unknown as { __trailerMute?: boolean }
  w.__trailerMute = true
  run()
  w.__trailerMute = false
}

const look = (from: Vec3, to: Vec3, fov: number): CameraPose => ({ pos: from, look: to, fov })
const cell = (c: number, r: number) => cellCenter(c, r)

// --- Caméra « à la 1re personne » : marche à vitesse constante de `from` à
// `to` (léger balancement de la tête), regard de `lookFrom` vers `lookTo`
const STRIDE = 0.95
function walkCamera(from: Vec3, to: Vec3, lookFrom: Vec3, lookTo: Vec3, duration: number, fov = 60, bob = 0.022) {
  return (t: number): CameraPose => {
    const k = Math.min(1, Math.max(0, t / duration))
    const pos: Vec3 = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k]
    const walked = Math.hypot(to[0] - from[0], to[2] - from[2]) * k
    pos[1] += Math.abs(Math.sin((walked / STRIDE) * Math.PI)) * bob
    const lookAt: Vec3 = [
      lookFrom[0] + (lookTo[0] - lookFrom[0]) * k,
      lookFrom[1] + (lookTo[1] - lookFrom[1]) * k,
      lookFrom[2] + (lookTo[2] - lookFrom[2]) * k,
    ]
    return { pos, look: lookAt, fov }
  }
}

// Bruits de pas de A quand la caméra marche (un pas tous les STRIDE m)
function walkSteps(from: Vec3, to: Vec3, duration: number, firstAt = 0.25) {
  let last = -1
  return (t: number) => {
    if (t < 0.02) last = -1
    const walked = Math.hypot(to[0] - from[0], to[2] - from[2]) * Math.min(1, t / duration)
    const step = Math.floor(walked / STRIDE + (1 - firstAt))
    if (step > last) {
      if (last >= 0 || step > 0) playFootstep()
      last = step
    }
  }
}

// Hauteur des pieds dans l'escalier du hub (7 marches de 19 cm sur 30 cm,
// du bord du hub vers le Sud), en rampe
const STAIR_START_Z = -4 - 0.15
function stairFeet(z: number) {
  return FLOOR_Y + Math.min(7, Math.max(0, (STAIR_START_Z - z) / 0.3)) * 0.19
}
function stairsWalker(x: number, z0: number, delay: number) {
  return (t: number): ActorPose => {
    const z = z0 + Math.max(0, t - delay) * WALK
    return { x, z, y: stairFeet(z), yaw: Math.PI, anim: t < delay ? 'idle' : 'walk' }
  }
}

// Repères du labyrinthe (graine 1033) ------------------------------------------------------
const ENTRANCE = cell(4, 0)
const CROUCH_CELL = cell(4, 2) // passage accroupi vers le Nord (4, 3)
const BATTERY_CELL = cell(7, 2) // impasse : carton contre le mur Nord
const LONG_COLUMN = cell(6, 2) // couloir Nord-Sud jusqu'au croisement (6, 6)
const DASH_CROSSING = cell(6, 6)
const ROW7_Z = cell(0, 7).z // couloir Est-Ouest de 36 m (rangée 7)
const ROW0_Z = ENTRANCE.z // couloir Est-Ouest de l'entrée (rangée 0)

// Photo : la tête de taureau (un vrai objectif de l'étage, placé dans
// l'impasse (0, 3) avec cette graine), vue depuis la case voisine (1, 3)
const BULL: Vec3 = [385.75, FLOOR_Y + 0.45, 25.85]
const PHOTO_FROM: Vec3 = [389.3, EYE, 25.4]
const PHOTO_TO: Vec3 = [387.45, EYE - 0.3, 25.55]

// Passage accroupi (plan 4) : de la case (4, 2) à la case (4, 3)
const CROUCH_FROM = 21.0
const CROUCH_TO = 25.1
const CROUCH_EYE = FLOOR_Y + 0.9

// Instant où la lampe meurt dans l'avant-dernier plan
const LAMP_DIES = 1.1

// A et B entrent dans le labyrinthe (plan 2)
// Entrée dans le labyrinthe, à la 1re personne de A : B passe devant, puis
// tourne dans le premier couloir (rangée 0, vers l'Est) ; le regard le suit
const entryB = actorScript({ x: HUB_X + 0.3, z: 11.0, yaw: Math.PI, anim: 'walk' }, [
  { to: [HUB_X + 0.35, 14.45], speed: 1.75, anim: 'walk' },
  { to: [HUB_X + 6, 14.45], speed: 1.75, anim: 'walk' },
])
const ENTRY_FROM: Vec3 = [HUB_X - 0.1, EYE, 9.0]
const ENTRY_TO: Vec3 = [HUB_X - 0.05, EYE, 14.2]
const entryWalk = walkCamera(ENTRY_FROM, ENTRY_TO, [HUB_X, EYE, 16], [HUB_X, EYE, 16], 2.6, 60)

export const SHOTS: Shot[] = [
  // 1. Arrivée : A et B sortent du noir de l'escalier, dans le hub du -2
  {
    name: 'arrivee',
    duration: 1.8,
    fadeIn: 0.35,
    enter: () => {
      muted(() => debugSetBattery(1))
    },
    a: stairsWalker(HUB_X + 0.35, -6.1, 0),
    b: stairsWalker(HUB_X - 0.35, -6.4, 0.18),
    camera: cameraKeys([
      { t: 0, pos: [HUB_X + 1.5, -0.15, 2.4], look: [HUB_X, -0.55, -4.6], fov: 48 },
      { t: 1.8, pos: [HUB_X + 1.3, -0.2, 1.6], look: [HUB_X, -0.6, -4.4], fov: 48 },
    ]),
  },

  // 2. Entrée dans le labyrinthe (1re personne de A) : B passe devant et
  //    tourne dans le premier couloir, nos lampes le découvrent
  {
    name: 'entree',
    duration: 2.6,
    enter: () => {
      muted(() => {
        // Chacun a pris sa lampe dans l'armoire du hub
        takeFlashlight(0)
        dispatchSharedEvent('flashlight-taken', { index: 1 })
        debugSetBattery(0.93)
      })
    },
    frame: walkSteps(ENTRY_FROM, ENTRY_TO, 2.6),
    b: (t) => ({ ...entryB(t), lamp: true, beam: 1, beamPitch: -0.1 }),
    camera: (t) => {
      const pose = entryWalk(t)
      // Le regard suit B qui tourne vers l'Est, et découvre le couloir
      const k = smoothstep((t - 1.6) / 0.9)
      pose.look = [HUB_X + 0.3 + k * 12, EYE - 0.3, 16 - k * 1.5]
      return pose
    },
  },

  // 3. En route : à la 1re personne, seul, dans le grand couloir de la
  //    rangée 7
  {
    name: 'deplacement',
    duration: 2.2,
    enter: () => {
      muted(() => debugSetBattery(0.8))
    },
    frame: walkSteps([386.3, EYE, ROW7_Z], [389.8, EYE, ROW7_Z], 2.2),
    camera: walkCamera([386.3, EYE, ROW7_Z + 0.2], [389.8, EYE, ROW7_Z + 0.15], [410, EYE - 0.3, ROW7_Z], [410, EYE - 0.35, ROW7_Z - 0.1], 2.2, 60),
  },

  // 4. Passage accroupi, à la 1re personne : on se baisse sous le faisceau
  //    de tuyaux, puis on se relève de l'autre côté
  {
    name: 'accroupi',
    duration: 2.0,
    frame: walkSteps([CROUCH_CELL.x, EYE, CROUCH_FROM], [CROUCH_CELL.x, EYE, CROUCH_TO], 2.0),
    camera: (t) => {
      const z = CROUCH_FROM + (CROUCH_TO - CROUCH_FROM) * (t / 2.0)
      // Debout, accroupi sous les tuyaux (z 22,8 à 24,2), debout
      const down = smoothstep((z - 21.9) / 0.7) * (1 - smoothstep((z - 24.4) / 0.7))
      const y = EYE - (EYE - CROUCH_EYE) * down
      // Accroupi, le regard monte un peu : les tuyaux défilent au-dessus
      const up = down * (1 - smoothstep((z - 23.3) / 0.9))
      return look([CROUCH_CELL.x + 0.1, y, z], [CROUCH_CELL.x, y - 0.05 + 0.25 * (1 - down) + 1.1 * up, z + 4], 60)
    },
  },

  // 5. Photo : on s'approche d'un objet, on sort l'appareil, le flash
  //    éclaire tout le couloir
  {
    name: 'photo',
    duration: 1.8,
    enter: () => {
      muted(() => debugSetBattery(0.7))
    },
    cues: [
      { at: 0.7, run: () => muted(() => openViewfinder({ instant: true })) },
      { at: 1.2, run: takePhoto },
      { at: 1.75, run: () => muted(() => closeViewfinder({ putAway: false, force: true })) },
    ],
    frame: walkSteps(PHOTO_FROM, PHOTO_TO, 0.65),
    camera: (t) => walkCamera(PHOTO_FROM, PHOTO_TO, BULL, BULL, 0.65, 56)(Math.min(t, 0.65)),
  },

  // 6. La créature traverse un croisement au bout du couloir ; on s'arrête,
  //    puis on recule
  {
    name: 'creature',
    duration: 2.0,
    enter: () => {
      muted(() => debugSetBattery(0.62))
    },
    cues: [{ at: 0.95, run: () => trailerDash(DASH_CROSSING.x, DASH_CROSSING.z, 'x', 1) }],
    frame: walkSteps([LONG_COLUMN.x, EYE, 22.6], [LONG_COLUMN.x, EYE, 23.9], 0.8),
    camera: (t) => {
      const target: Vec3 = [LONG_COLUMN.x, EYE - 0.15, DASH_CROSSING.z]
      const base = walkCamera([LONG_COLUMN.x, EYE, 22.6], [LONG_COLUMN.x, EYE, 23.9], target, target, 0.8, 52)(Math.min(t, 0.8))
      const recoil = smoothstep((t - 1.6) / 0.25)
      base.pos[2] -= recoil * 0.35
      return { ...base, shake: t > 1.6 ? 0.012 * (1 - recoil * 0.6) : 0 }
    },
  },

  // 7. Piles : la lampe vacille, jauge rouge ; au fond d'une impasse, un
  //    carton de piles, la jauge remonte
  {
    name: 'piles',
    duration: 2.8,
    hud: true,
    prompt: true,
    enter: () => {
      muted(() => debugSetBattery(0.15))
      // Regard vers le carton (Nord) : l'invite « Prendre des piles » du jeu
      // apparaît quand on arrive devant
      setLook(Math.PI, -0.6)
    },
    cues: [
      {
        at: 1.5,
        run: () => {
          if (takeBatteries('spot-1')) {
            addBatteryCharge(BATTERY_PICKUP_CHARGE)
            playBatteryInsert()
          }
        },
      },
    ],
    frame: walkSteps([BATTERY_CELL.x, EYE, 18.9], [BATTERY_CELL.x, EYE, 21.3], 1.0),
    camera: (t) =>
      walkCamera(
        [BATTERY_CELL.x - 0.15, EYE + 0.05, 18.9],
        [BATTERY_CELL.x - 0.1, EYE - 0.1, 21.3],
        [BATTERY_CELL.x, FLOOR_Y + 0.7, 22.6],
        [BATTERY_CELL.x, FLOOR_Y + 0.4, 22.55],
        1.0,
        58,
      )(Math.min(t, 1.0)),
  },

  // 8. « Et si cela arrive… » : la lampe meurt dans le couloir de l'entrée,
  //    noir, le cœur se met à battre (pas de pas : on ne bouge plus)
  {
    name: 'noir',
    duration: 2.8,
    hud: true,
    frame: (t) => {
      muted(() => debugSetBattery(t < LAMP_DIES ? 0.001 + 0.05 * (1 - t / LAMP_DIES) : 0))
    },
    camera: (t) => look([390.0, EYE - t * 0.015, ROW0_Z + 0.1], [418, EYE - 0.2 - t * 0.02, ROW0_Z - 0.1], 60),
  },

  // 9. Carton de fin (le cœur bat toujours)
  {
    name: 'fin',
    duration: 2.6,
    black: true,
    camera: () => look([390.0, EYE - 0.04, ROW0_Z + 0.1], [418, EYE - 0.26, ROW0_Z - 0.1], 60),
    card: {
      overline: '— devlog #4 —',
      title: 'BACKROOMS',
      lines: ['Niveau -2 : le labyrinthe', 'Sortie très bientôt'],
      from: 0.15,
      to: 2.6,
    },
  },
]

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
  { text: 'Une lampe chacun.', from: shotStart('entree') + 1.0, to: shotStart('deplacement') - 0.05, fade: 0.25 },
  { text: 'Vous n’êtes pas seuls.', from: shotStart('creature') + 1.45, to: shotStart('piles') - 0.05, fade: 0.15 },
  { text: 'Ne tombez jamais à 0 %.', from: shotStart('piles') + 1.75, to: shotStart('noir') - 0.05, fade: 0.2 },
  { text: 'Et si cela arrive…', from: shotStart('noir') + LAMP_DIES + 0.25, to: shotStart('fin') - 0.05, fade: 0.25 },
)

export const TRAILER_DURATION = SHOTS.reduce((total, shot) => total + shot.duration, 0)
