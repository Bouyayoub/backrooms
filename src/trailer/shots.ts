import type { ActorPose, MonsterPose } from './TrailerActors'
import type { LoadingPhase } from '../loading/loadingState'
import { smoothstep, yawToward, type CameraPose, type Vec3 } from './trailerPaths'
import { FLOOR_Y } from '../scene/dimensions'
import { closeViewfinder, openViewfinder, takePhoto } from '../photo/photoState'
import { TRAILER_POV, TRAILER_SCENE } from './trailerMode'
import { trailerStick } from '../input/VirtualJoystick'

// LE SCÉNARIO DU TRAILER (sortie, 2026-12) : une seule scène dans la salle
// de départ du niveau 0, filmée DEUX fois (voir trailerMode.ts) : à la 3e
// personne derrière A (&pov=a, l'écran du PC) puis derrière B (&pov=b,
// l'écran du téléphone, &touch). Le montage (tools/trailer/montage-sortie.mjs)
// les met côte à côte, entre les vrais menus filmés par capture-ui.mjs.
// A et B avancent vers la porte au scotch bleu, A se tourne vers B et le
// prend en photo (flash visible sur les deux écrans), puis ils franchissent
// la porte l'un après l'autre.
// Le scénario du devlog #4 (niveau -2) est dans git (commit c86ae5b).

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

// Textes sur le temps global du trailer (aucun : le montage les ajoute)
export const CAPTIONS: { text: string; from: number; to: number; fade?: number }[] = []

const EYE = 1.6
// La vraie caméra du jeu (PlayerController) : derrière et au-dessus de la
// tête, champ de 70°, 45° dans le viseur
const BACK = 1.8
const UP = 0.4
const FOV = 70
const VIEWFINDER_FOV = 45

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const clamp01 = (k: number) => Math.min(1, Math.max(0, k))
// Angle le plus court de a vers b
function lerpAngle(a: number, b: number, k: number) {
  let d = b - a
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  return a + d * k
}

// Caméra du jeu derrière un personnage (regard dans l'axe de son corps)
function behind(pose: ActorPose, pitch = -0.1): CameraPose {
  const eyeY = (pose.y ?? FLOOR_Y) + EYE
  const pos: Vec3 = [pose.x + BACK * Math.sin(pose.yaw), eyeY + UP, pose.z + BACK * Math.cos(pose.yaw)]
  const look: Vec3 = [
    pos[0] - Math.sin(pose.yaw) * Math.cos(pitch) * 10,
    pos[1] + Math.sin(pitch) * 10,
    pos[2] - Math.cos(pose.yaw) * Math.cos(pitch) * 10,
  ]
  return { pos, look, fov: FOV }
}

// Un personnage qui suit des points de passage à vitesse constante (m/s)
// à partir de t0, tourné dans le sens de la marche
type Walk = { t0: number; speed: number; points: [number, number][] }
function walkDuration(walk: Walk) {
  let length = 0
  for (let i = 1; i < walk.points.length; i++) length += Math.hypot(walk.points[i][0] - walk.points[i - 1][0], walk.points[i][1] - walk.points[i - 1][1])
  return length / walk.speed
}
function walkAt(walk: Walk, t: number) {
  let left = Math.max(0, t - walk.t0) * walk.speed
  for (let i = 1; i < walk.points.length; i++) {
    const [x0, z0] = walk.points[i - 1]
    const [x1, z1] = walk.points[i]
    const length = Math.hypot(x1 - x0, z1 - z0)
    if (left <= length || i === walk.points.length - 1) {
      const k = clamp01(left / length)
      return { x: lerp(x0, x1, k), z: lerp(z0, z1, k), yaw: yawToward(x0, z0, x1, z1) }
    }
    left -= length
  }
  const [x, z] = walk.points[walk.points.length - 1]
  return { x, z, yaw: 0 }
}

// --- Mise en scène (salle de départ : x -4 à 4, z 15 à 23 ; cabine en
// (3,5 ; 19), tableau sur le mur Ouest, porte au scotch bleu au milieu du
// mur du fond, en (0 ; 15)) --------------------------------------------------
// Ils avancent vers la porte, s'arrêtent le temps de la photo, puis la
// franchissent l'un après l'autre (B devant)
const A_WALK: Walk = { t0: 0, speed: 0.95, points: [[0.55, 21.1], [0.45, 18.7]] }
const B_WALK: Walk = { t0: 0, speed: 1.05, points: [[-1.1, 20.9], [-0.95, 17.9]] }
const A_SPOT = A_WALK.points[1]
const B_SPOT = B_WALK.points[1]
const A_FACE_B = yawToward(A_SPOT[0], A_SPOT[1], B_SPOT[0], B_SPOT[1])
// B regarde un peu à gauche de A : sinon, vu de derrière B (écran du
// téléphone), son propre corps cache A
const B_FACE_A = yawToward(B_SPOT[0], B_SPOT[1], A_SPOT[0], A_SPOT[1]) + 0.4
const DOOR_Z = 15
const B_LEAVE: Walk = { t0: 5.6, speed: 1.5, points: [B_SPOT, [-0.1, DOOR_Z + 0.9], [-0.05, DOOR_Z - 1.6]] }
// A attend que B soit passé : sinon, vu de derrière B, il frôle la caméra
const A_LEAVE: Walk = { t0: 7.0, speed: 1.2, points: [A_SPOT, [0.3, DOOR_Z + 1.4], [0.05, DOOR_Z - 1.2]] }
const A_WALK_END = A_WALK.t0 + walkDuration(A_WALK)
const B_WALK_END = B_WALK.t0 + walkDuration(B_WALK)
const B_LEAVE_END = B_LEAVE.t0 + walkDuration(B_LEAVE)

// Photo : A sort l'appareil, vise B, flash, range l'appareil
const TURN_A = [A_WALK_END, A_WALK_END + 0.6] as const
const PHOTO_ANIM = 3.2
const VIEW_IN = [3.35, 3.85] as const // caméra de A : de derrière lui à ses yeux
const VIEWFINDER_OPEN = 3.85
const SHOT_AT = 4.45
const VIEWFINDER_CLOSE = 5.15
const VIEW_OUT = [5.15, 5.6] as const
const PUT_AWAY = 5.15

function poseA(t: number): ActorPose {
  if (t < A_WALK_END) return { ...walkAt(A_WALK, t), anim: 'walk' }
  if (t < A_LEAVE.t0) {
    const yaw = lerpAngle(0, A_FACE_B, smoothstep((t - TURN_A[0]) / (TURN_A[1] - TURN_A[0])))
    const anim = t >= PUT_AWAY ? 'putawaycamera' : t >= PHOTO_ANIM ? 'takephoto' : 'idle'
    return { x: A_SPOT[0], z: A_SPOT[1], yaw, anim }
  }
  const leave = walkAt(A_LEAVE, t)
  // Se remet dans le sens de la marche en repartant
  return { ...leave, yaw: lerpAngle(A_FACE_B, leave.yaw, smoothstep((t - A_LEAVE.t0) / 0.5)), anim: 'walk' }
}

function poseB(t: number): ActorPose {
  if (t < B_WALK_END) return { ...walkAt(B_WALK, t), anim: 'walk' }
  if (t < B_LEAVE.t0) {
    const yaw = lerpAngle(0, B_FACE_A, smoothstep((t - B_WALK_END) / 0.6))
    return { x: B_SPOT[0], z: B_SPOT[1], yaw, anim: 'idle' }
  }
  const leave = walkAt(B_LEAVE, t)
  return { ...leave, yaw: lerpAngle(B_FACE_A, leave.yaw, smoothstep((t - B_LEAVE.t0) / 0.5)), anim: 'walk' }
}

// Vue de A (PC) : derrière lui, puis à ses yeux pendant le viseur
// 0 = derrière A, 1 = à ses yeux
function viewBlend(t: number) {
  return Math.min(smoothstep((t - VIEW_IN[0]) / (VIEW_IN[1] - VIEW_IN[0])), 1 - smoothstep((t - VIEW_OUT[0]) / (VIEW_OUT[1] - VIEW_OUT[0])))
}

function cameraA(t: number): CameraPose {
  const a = poseA(t)
  const third = behind(a)
  const k = viewBlend(t)
  if (k <= 0) return third
  // Viseur : aux yeux de A, sur le haut du corps de B
  const eye: Vec3 = [a.x, FLOOR_Y + EYE, a.z]
  const target: Vec3 = [B_SPOT[0], FLOOR_Y + 1.25, B_SPOT[1]]
  const pos: Vec3 = [lerp(third.pos[0], eye[0], k), lerp(third.pos[1], eye[1], k), lerp(third.pos[2], eye[2], k)]
  const look: Vec3 = [lerp(third.look[0], target[0], k), lerp(third.look[1], target[1], k), lerp(third.look[2], target[2], k)]
  return { pos, look, fov: lerp(FOV, VIEWFINDER_FOV, k) }
}

// Pouce de B sur le joystick (vue téléphone) : vers l'avant quand il marche
function stickB(t: number) {
  if (t < B_WALK_END - 0.1) return { x: 0.04, y: -0.9 }
  if (t >= B_LEAVE.t0 && t < B_LEAVE_END) return { x: 0.25, y: -0.88 }
  return null
}

// Décor seul (fond du montage, voir montage-sortie.mjs) : la salle de
// départ vue depuis le mur du fond, cabine à gauche, tableau à droite
const DECOR_VIEWS: CameraPose[] = [{ pos: [-0.3, FLOOR_Y + 1.15, 15.6], look: [0.2, FLOOR_Y + 1.3, 30], fov: 74 }]

const SCENES: Record<string, Shot[]> = {
  decor: [
    {
      name: 'decor',
      duration: DECOR_VIEWS.length,
      camera: (t) => DECOR_VIEWS[Math.min(DECOR_VIEWS.length - 1, Math.floor(t))],
    },
  ],
}

const RENCONTRE: Shot[] = [
  {
    name: 'rencontre',
    duration: 9.0,
    cues: [
      // Le viseur (interface, son) seulement à l'écran de A ; le flash et le
      // déclic, eux, existent dans les deux prises de vue
      { at: VIEWFINDER_OPEN, run: () => openViewfinder({ instant: true }) },
      { at: SHOT_AT, run: takePhoto },
      { at: VIEWFINDER_CLOSE, run: () => closeViewfinder({ putAway: false, force: true }) },
    ],
    frame: (t) => {
      if (TRAILER_POV === 'b') trailerStick(stickB(t))
    },
    // Vue de A : son corps disparaît quand la caméra passe à ses yeux
    a: (t) => ({ ...poseA(t), hidden: TRAILER_POV === 'a' && viewBlend(t) > 0.3 }),
    b: poseB,
    monster: (): MonsterPose | null => null,
    camera: (t) => (TRAILER_POV === 'b' ? behind(poseB(t)) : cameraA(t)),
  },
]

export const SHOTS: Shot[] = SCENES[TRAILER_SCENE] ?? RENCONTRE

export const TRAILER_DURATION = SHOTS.reduce((total, shot) => total + shot.duration, 0)
