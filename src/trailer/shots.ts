import type { ActorPose, MonsterPose } from './TrailerActors'
import type { LoadingPhase } from '../loading/loadingState'
import { actorScript, cameraKeys, scriptDuration, yawToward, type CameraPose, type Step } from './trailerPaths'
import { ROOM_WIDTH } from '../scene/dimensions'
import { getZoneBounds, MINUS1_OFFSET } from '../scene/zoneConfig'
import { DOOR_PLATES } from '../gameplay/doorPuzzleConfig'
import { BOARD_Z } from '../gameplay/objectiveBoardConfig'
import { PHONE_X, PHONE_Z } from '../gameplay/telephoneBoothConfig'
import { WINCH_X, WINCH_Z, DUCT_Z, DUCT_ENTRY_X } from '../gameplay/ventConfig'
import { NEON_CORRIDOR, NEON_CORRIDOR_Z, NEON_BUTTONS, neonCenterX } from '../gameplay/neonConfig'
import { TILES, SCREEN_POSITION } from '../gameplay/lightsOutConfig'
import { GRID_SIZE, TILE_COUNT, isTileLit, pressTile } from '../gameplay/lightsOutState'
import { KEYPAD_POSITION } from '../gameplay/elevatorConfig'
import { openKeypad, requestElevatorTravel } from '../gameplay/elevatorState'
import { getElevatorCode } from '../gameplay/elevatorCode'
import { setGhostWinchHeld } from '../gameplay/ventState'
import { setGhostNeonButton, setNeonReveal } from '../gameplay/neonState'
import { openViewfinder, takePhoto, closeViewfinder } from '../photo/photoState'
import { playButtonClick, playMonsterScream } from '../audio/soundManager'

// LE SCÉNARIO DU TRAILER : une suite de shots, joués dans l'ordre. Chaque
// shot décrit, en fonction de son temps local t (secondes) :
// - la caméra, les deux personnages (A = "le joueur", B = le coéquipier) et
//   éventuellement le monstre ;
// - des événements ponctuels (cues) qui actionnent les VRAIES mécaniques
//   du jeu (fantômes de debug, fonctions des énigmes) ;
// - les textes et fondus de la surimpression.
// Les mécaniques basées sur la position (plaques, couloir des néons, sons
// de l'ascenseur) réagissent d'elles-mêmes : A est publié comme position du
// joueur et B comme joueur distant (voir TrailerRig).

export type Cue = { at: number; run: () => void }

export type Shot = {
  name: string
  duration: number
  fadeIn?: number
  fadeOut?: number
  blackFrom?: number // coupe au noir sec à partir de cet instant
  black?: boolean // carton sur fond noir
  enter?: () => Cue[] | void // appelé une fois au début du shot
  cues?: Cue[]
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

const SPAWN = getZoneBounds('spawn')
const SECOND_ROOM = getZoneBounds('second-room')
const NEON_END_ROOM = getZoneBounds('neon-end-room')
const BOARD_X = -ROOM_WIDTH / 2
const TEDDY = { x: ROOM_WIDTH / 2 - 1, z: SECOND_ROOM.minZ + 1.2 } // voir TeddyBear.tsx
const NEAR_PLATE = DOOR_PLATES.find((plate) => plate.id === 'near')!
const DOOR_Z = SECOND_ROOM.minZ
const NEAR_NEON_BUTTON = NEON_BUTTONS.find((button) => button.id === 'near')!
const M1 = MINUS1_OFFSET.x

const RUN = 3.2 // vitesse du joueur dans le jeu (MOVE_SPEED)
const WALK = 1.6

const still = (pose: ActorPose) => () => pose

// Clavier : la vue du clavier écoute les touches sur window (voir KeypadView)
function typeKey(key: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key }))
}

// Sons coupés pendant une mise en place invisible (voir le script de capture)
function muted(run: () => void) {
  const w = window as unknown as { __trailerMute?: boolean }
  w.__trailerMute = true
  run()
  w.__trailerMute = false
}

// --- Lights Out : solution de la grille actuelle -------------------------------
// Chaque appui inverse la dalle et ses voisines (voir lightsOutState) : on
// cherche le plus petit ensemble d'appuis qui allume tout (512 essais).
function solveLightsOut(): number[] {
  let best: number[] | null = null
  for (let mask = 1; mask < 1 << TILE_COUNT; mask++) {
    const grid = Array.from({ length: TILE_COUNT }, (_, i) => isTileLit(i))
    const presses: number[] = []
    for (let i = 0; i < TILE_COUNT; i++) {
      if (!(mask & (1 << i))) continue
      presses.push(i)
      const row = Math.floor(i / GRID_SIZE)
      const col = i % GRID_SIZE
      const affected = [i]
      if (row > 0) affected.push(i - GRID_SIZE)
      if (row < GRID_SIZE - 1) affected.push(i + GRID_SIZE)
      if (col > 0) affected.push(i - 1)
      if (col < GRID_SIZE - 1) affected.push(i + 1)
      affected.forEach((tile) => (grid[tile] = !grid[tile]))
    }
    if (grid.every(Boolean) && (!best || presses.length < best.length)) best = presses
  }
  return best ?? []
}

let lightsOutA: (t: number) => ActorPose = still({ x: NEON_END_ROOM.maxX - 1, z: NEON_CORRIDOR_Z, yaw: Math.PI / 2, anim: 'idle' })

// --- Ascenseur : instants clés ---------------------------------------------------
// Le trajet (fermeture 1,5 s + descente 5 s, voir elevatorState) est lancé
// dans le shot "cabine" ; les shots suivants sont calés pour que l'arrivée
// tombe juste avant le shot du niveau -1.
const CABIN_REQUEST_AT = 4.1
const CABIN_DURATION = 4.3

export const SHOTS: Shot[] = [
  // 0. L'écran de chargement du jeu : téléchargement, préparation, prêt
  {
    name: 'intro',
    duration: 5.2,
    black: true,
    camera: () => ({ pos: [0, 0, SPAWN.maxZ - 1], look: [0, 0, SPAWN.minZ], fov: 60 }),
    loading: (t) => {
      if (t < 3) {
        // Avancement par à-coups, comme un vrai téléchargement
        const k = t / 3
        const ratio = Math.min(1, k * k * (3 - 2 * k) + Math.sin(t * 9) * 0.015 * (1 - k))
        return { phase: 'downloading', ratio: Math.max(0, ratio), opacity: Math.min(1, t / 0.4) }
      }
      if (t < 3.8) return { phase: 'preparing', ratio: 1, opacity: 1 }
      return { phase: 'ready', ratio: 1, opacity: 1 }
    },
  },

  // 1. Salle de départ : B arrive du téléphone, A attend devant le tableau
  {
    name: 'spawn',
    duration: 5,
    fadeIn: 1.5,
    // L'écran de chargement s'efface sur le noir, puis la salle apparaît
    loading: (t) => (t < 0.6 ? { phase: 'ready', ratio: 1, opacity: 1 - t / 0.6 } : null),
    a: still({ x: BOARD_X + 1.6, z: BOARD_Z - 0.6, yaw: Math.PI / 2, anim: 'idle' }),
    b: actorScript({ x: PHONE_X - 0.9, z: PHONE_Z + 0.3, yaw: Math.PI / 2 }, [
      { wait: 0.8 },
      { to: [BOARD_X + 1.9, BOARD_Z + 0.9], speed: RUN },
      { wait: 9, yaw: Math.PI / 2 + 0.25 },
    ]),
    camera: cameraKeys([
      { t: 0, pos: [2.2, 0.35, BOARD_Z + 3.4], look: [BOARD_X + 0.4, -0.1, BOARD_Z], fov: 55 },
      { t: 5, pos: [1.0, 0.15, BOARD_Z + 2.2], look: [BOARD_X + 0.4, -0.05, BOARD_Z + 0.2], fov: 52 },
    ]),
    caption: { text: 'Deux joueurs.', from: 1.6, to: 4.7 },
  },

  // 2. Salle 2 : A photographie l'ours en peluche, flash
  {
    name: 'photo',
    duration: 4.5,
    a: still({ x: 0.6, z: 9.6, yaw: yawToward(0.6, 9.6, TEDDY.x, TEDDY.z), anim: 'idle' }),
    b: actorScript({ x: -2.6, z: 10.2, yaw: 2.6 }, [{ to: [-1.5, 8.6], speed: 1.1, anim: 'walk' }, { wait: 9, yaw: -0.9 }]),
    camera: cameraKeys([
      // Derrière l'épaule droite de A, devant les murets (z = 11)
      { t: 0, pos: [0.35, 0.3, 10.65], look: [1.9, -0.9, 8.3], fov: 46 },
      { t: 4.5, pos: [0.5, 0.22, 10.45], look: [2.0, -0.95, 8.3], fov: 42 },
    ]),
    cues: [
      {
        at: 2.3,
        run: () => {
          // Viseur ouvert et refermé dans la même image : le flash et le
          // son du jeu, sans afficher l'interface du viseur
          openViewfinder({ instant: true })
          takePhoto()
          closeViewfinder()
        },
      },
    ],
    flashes: [2.3],
    caption: { text: 'Un appareil photo.', from: 2.7, to: 4.4 },
  },

  // 3. Le sas : A sur la plaque, la porte s'ouvre, B passe
  {
    name: 'sas',
    duration: 5,
    a: actorScript({ x: -1.3, z: 9.9, yaw: 2.4 }, [
      { wait: 0.2 },
      { to: [NEAR_PLATE.x, NEAR_PLATE.z], speed: 2.6 },
      { wait: 9, yaw: yawToward(NEAR_PLATE.x, NEAR_PLATE.z, 0, DOOR_Z) },
    ]),
    b: actorScript({ x: 1.3, z: 9.4, yaw: yawToward(1.3, 9.4, 0, DOOR_Z) }, [
      { wait: 1.6 },
      { to: [0, DOOR_Z + 0.9], speed: RUN },
      { to: [0, DOOR_Z - 3.5], speed: RUN },
    ]),
    camera: cameraKeys([
      { t: 0, pos: [2.7, 0.55, 10.5], look: [-0.6, -0.5, DOOR_Z], fov: 62 },
      { t: 5, pos: [2.2, 0.35, 10.2], look: [-0.3, -0.4, DOOR_Z - 0.5], fov: 58 },
    ]),
    caption: { text: 'Des épreuves à deux.', from: 2.2, to: 4.8 },
  },

  // 4. Le conduit : B tient la manivelle, A s'y glisse accroupi
  {
    name: 'conduit',
    duration: 5,
    cues: [{ at: 0.6, run: () => setGhostWinchHeld(true) }],
    b: still({ x: WINCH_X + 0.65, z: WINCH_Z, yaw: Math.PI / 2, anim: 'idle' }),
    a: actorScript({ x: DUCT_ENTRY_X + 2.8, z: DUCT_Z - 0.4, yaw: Math.PI / 2, anim: 'crouch' }, [
      { wait: 1.4 },
      { to: [DUCT_ENTRY_X + 0.4, DUCT_Z], speed: 1.8, anim: 'crouchwalk' },
      { to: [DUCT_ENTRY_X - 3.5, DUCT_Z], speed: 1.8, anim: 'crouchwalk' },
    ]),
    camera: cameraKeys([
      // Le conduit à gauche, B à la manivelle à droite
      { t: 0, pos: [WINCH_X, -0.4, WINCH_Z - 4.2], look: [DUCT_ENTRY_X + 2.8, -0.7, DUCT_Z], fov: 70 },
      { t: 5, pos: [WINCH_X - 0.4, -0.5, WINCH_Z - 3.8], look: [DUCT_ENTRY_X + 2.4, -0.75, DUCT_Z], fov: 66 },
    ]),
  },

  // 5. Le couloir des néons : B lâche le bouton, l'obscurité poursuit A
  {
    name: 'neons',
    duration: 7,
    enter: () => {
      setGhostWinchHeld(false)
      setGhostNeonButton('near')
    },
    cues: [{ at: 2.8, run: () => setGhostNeonButton(null) }],
    b: still({ x: NEAR_NEON_BUTTON.wallX + 0.55, z: NEAR_NEON_BUTTON.z, yaw: -Math.PI / 2, anim: 'idle' }),
    a: actorScript({ x: NEON_CORRIDOR.maxX - 0.6, z: NEON_CORRIDOR_Z, yaw: Math.PI / 2 }, [
      { wait: 0.3 },
      { to: [NEON_END_ROOM.maxX - 3, NEON_CORRIDOR_Z], speed: RUN },
    ]),
    // Caméra qui recule devant A, tout le long du couloir
    camera: (t) => {
      const a = SHOTS[5].a!(t)!
      return {
        pos: [a.x - 2.7, 0.05, NEON_CORRIDOR_Z + 0.35],
        look: [a.x, -0.05, NEON_CORRIDOR_Z],
        fov: 62,
      }
    },
    caption: { text: 'Ne restez pas dans le noir.', from: 4.0, to: 6.8 },
  },

  // 6. Le monstre, une seconde, sous un néon qui se rallume
  {
    name: 'monstre',
    duration: 2.3,
    blackFrom: 1.6,
    monster: (t) => ({
      x: neonCenterX(2),
      z: NEON_CORRIDOR_Z,
      // Le modèle regarde vers +Z : tourné vers la caméra (voir JumpscareMonster)
      yaw: Math.atan2(NEON_CORRIDOR.maxX - 2.6 - neonCenterX(2), 0.2),
      anim: t > 0.7 ? 'scream' : 'idle',
    }),
    camera: cameraKeys([
      { t: 0, pos: [NEON_CORRIDOR.maxX - 2.2, 0.0, NEON_CORRIDOR_Z + 0.25], look: [neonCenterX(2), 0.1, NEON_CORRIDOR_Z], fov: 55 },
      { t: 1.6, pos: [NEON_CORRIDOR.maxX - 3.0, 0.02, NEON_CORRIDOR_Z + 0.15], look: [neonCenterX(2), 0.25, NEON_CORRIDOR_Z], fov: 48 },
    ]),
    cues: [
      { at: 0.5, run: () => setNeonReveal(2) },
      { at: 0.6, run: () => setNeonReveal(null) },
      {
        at: 0.7,
        run: () => {
          setNeonReveal(2)
          playMonsterScream()
        },
      },
      { at: 1.6, run: () => setNeonReveal(null) },
    ],
  },

  // 7. Salle C : A finit le Lights Out, l'écran révèle la moitié du code
  {
    name: 'lights-out',
    duration: 5.8,
    fadeIn: 0.5,
    enter: () => {
      // On ne montre que les derniers appuis : les premiers sont faits
      // d'avance, hors champ et sans le son
      const solution = solveLightsOut()
      const shown = solution.slice(-3)
      muted(() => solution.slice(0, -3).forEach(pressTile))

      const start = { x: NEON_END_ROOM.maxX - 0.9, z: NEON_CORRIDOR_Z + 0.4, yaw: Math.PI / 2 }
      const steps: Step[] = [{ wait: 0.2 }]
      const cues: Cue[] = []
      shown.forEach((index) => {
        steps.push({ to: [TILES[index].x, TILES[index].z], speed: RUN })
        const pressAt = scriptDuration(start, steps) + 0.12
        cues.push({ at: pressAt, run: () => pressTile(index) })
        steps.push({ wait: 0.4 })
      })
      steps.push({ wait: 9, yaw: Math.PI / 2 })
      lightsOutA = actorScript(start, steps)
      return cues
    },
    a: (t) => lightsOutA(t),
    b: still({ x: NEON_END_ROOM.minX + 1.4, z: NEON_END_ROOM.maxZ - 0.9, yaw: yawToward(-61.6, 2.1, -59.4, -1), anim: 'idle' }),
    camera: cameraKeys([
      { t: 0, pos: [NEON_END_ROOM.maxX - 0.4, 1.15, 2.4], look: [-60.5, -0.9, -1.2], fov: 64 },
      { t: 3.9, pos: [NEON_END_ROOM.maxX - 1.2, 0.95, 1.6], look: [-60.8, -0.8, -1.2], fov: 62 },
      { t: 5.8, pos: [SCREEN_POSITION.x + 3.6, 0.4, SCREEN_POSITION.z + 0.5], look: [SCREEN_POSITION.x, SCREEN_POSITION.y, SCREEN_POSITION.z], fov: 50 },
    ]),
    caption: { text: 'Trouvez le code.', from: 4.2, to: 5.7 },
  },

  // 8. Le hub : les deux joueurs s'avancent vers l'ascenseur
  {
    name: 'hub',
    duration: 4.2,
    a: actorScript({ x: 0.65, z: -0.6, yaw: 0 }, [{ to: [0.65, -7.4], speed: 1.7, anim: 'walk' }]),
    b: actorScript({ x: -0.65, z: -0.2, yaw: 0 }, [{ wait: 0.1 }, { to: [-0.65, -7.4], speed: 1.7, anim: 'walk' }]),
    camera: cameraKeys([
      { t: 0, pos: [0, -0.55, 2.6], look: [0, 0.15, -9], fov: 56 },
      { t: 4.2, pos: [0, -0.35, 0.6], look: [0, 0.05, -9], fov: 54 },
    ]),
    caption: { text: 'Une seule sortie.', from: 1.2, to: 3.9 },
  },

  // 9. Le clavier : A entre le code, l'ascenseur s'ouvre
  {
    name: 'clavier',
    duration: 4.4,
    a: still({ x: KEYPAD_POSITION.x, z: KEYPAD_POSITION.z + 0.9, yaw: 0, anim: 'idle' }),
    b: still({ x: -0.5, z: KEYPAD_POSITION.z + 1.4, yaw: 0.2, anim: 'idle' }),
    camera: cameraKeys([
      { t: 0, pos: [KEYPAD_POSITION.x + 0.6, 0.3, KEYPAD_POSITION.z + 2.0], look: [KEYPAD_POSITION.x - 0.1, KEYPAD_POSITION.y, KEYPAD_POSITION.z], fov: 50 },
      { t: 4.4, pos: [KEYPAD_POSITION.x + 0.45, 0.2, KEYPAD_POSITION.z + 1.8], look: [KEYPAD_POSITION.x - 0.3, KEYPAD_POSITION.y + 0.1, KEYPAD_POSITION.z], fov: 50 },
    ]),
    enter: () => {
      const code = getElevatorCode()
      const cues: Cue[] = [{ at: 0.9, run: openKeypad }]
      code.split('').forEach((char, i) => cues.push({ at: 1.3 + i * 0.35, run: () => typeKey(char) }))
      cues.push({ at: 2.85, run: () => typeKey('Enter') })
      return cues
    },
  },

  // 10. Dans la cabine : ils entrent, se retournent, A appuie sur le bouton
  {
    name: 'cabine',
    duration: CABIN_DURATION,
    a: actorScript({ x: KEYPAD_POSITION.x, z: KEYPAD_POSITION.z + 0.9, yaw: 0 }, [
      { wait: 0.3 },
      { to: [0.5, -8.6], speed: WALK, anim: 'walk' },
      { to: [0.55, -10.15], speed: WALK, anim: 'walk' },
      { wait: 0.3, yaw: Math.PI },
      { to: [0.85, -9.75], speed: 1.2, anim: 'walk' },
      { wait: 9, yaw: -Math.PI / 2 },
    ]),
    b: actorScript({ x: -0.5, z: KEYPAD_POSITION.z + 1.4, yaw: 0.2 }, [
      { wait: 0.6 },
      { to: [-0.45, -8.6], speed: WALK, anim: 'walk' },
      { to: [-0.55, -10.2], speed: WALK, anim: 'walk' },
      { wait: 9, yaw: Math.PI },
    ]),
    camera: cameraKeys([
      { t: 0, pos: [0, 0.35, -11.55], look: [0, -0.2, -8], fov: 78 },
      { t: CABIN_DURATION, pos: [0, 0.3, -11.45], look: [0, -0.25, -8], fov: 76 },
    ]),
    cues: [
      {
        at: CABIN_REQUEST_AT,
        run: () => {
          playButtonClick()
          requestElevatorTravel(-1)
        },
      },
    ],
  },

  // 11. Depuis le hub : les portes se ferment, l'afficheur passe à ▼
  {
    name: 'fermeture',
    duration: 2.6,
    a: still({ x: 0.5, z: -10.2, yaw: Math.PI, anim: 'idle' }),
    b: still({ x: -0.55, z: -10.2, yaw: Math.PI, anim: 'idle' }),
    camera: cameraKeys([
      { t: 0, pos: [0, -0.05, -5.6], look: [0, -0.2, -9], fov: 56 },
      { t: 2.6, pos: [0, 0.25, -6.7], look: [0, 0.75, -9], fov: 50 },
    ]),
  },

  // 12. La descente
  {
    name: 'descente',
    duration: 3.8,
    a: still({ x: 0.5, z: -10.25, yaw: Math.PI, anim: 'idle' }),
    b: still({ x: -0.55, z: -10.2, yaw: Math.PI, anim: 'idle' }),
    camera: cameraKeys(
      [
        { t: 0, pos: [0, 0.15, -9.45], look: [0, -0.05, -10.6], fov: 72 },
        { t: 3.8, pos: [0, 0.1, -9.6], look: [0, -0.1, -10.6], fov: 70 },
      ],
      0.012,
    ),
    caption: { text: 'Plus profond.', from: 1.0, to: 3.4 },
  },

  // 13. Niveau -1 : les portes s'ouvrent sur les "poolrooms"
  {
    name: 'niveau-1',
    duration: 7.2,
    fadeOut: 1.2,
    a: actorScript({ x: M1 + 0.5, z: -10.25, yaw: Math.PI }, [
      { wait: 1.3 },
      { to: [M1 + 0.6, -8.6], speed: 1.5, anim: 'walk' },
      { to: [M1 + 1.5, -5.2], speed: 1.5, anim: 'walk' },
      { wait: 1.2, yaw: 2.4 },
      { wait: 9, yaw: 3.6 },
    ]),
    b: actorScript({ x: M1 - 0.55, z: -10.2, yaw: Math.PI }, [
      { wait: 1.5 },
      { to: [M1 - 0.5, -8.6], speed: 1.5, anim: 'walk' },
      { to: [M1 - 1.3, -5.7], speed: 1.5, anim: 'walk' },
      { wait: 1.0, yaw: -2.5 },
      { wait: 9, yaw: -3.4 },
    ]),
    camera: cameraKeys([
      { t: 0, pos: [M1, 0.4, -11.55], look: [M1, -0.15, -8], fov: 70 },
      { t: 1.6, pos: [M1, 0.35, -11.2], look: [M1, -0.1, -7], fov: 70 },
      { t: 4.5, pos: [M1, 0.3, -8.4], look: [M1, 0.0, 0], fov: 74 },
      { t: 7.2, pos: [M1, 0.75, -6.6], look: [M1, 0.15, 3], fov: 76 },
    ]),
    card: { overline: '— poolrooms —', title: 'Niveau -1', from: 4.2, to: 7.0 },
  },

  // 14. Carton de fin
  {
    name: 'fin',
    duration: 5.5,
    black: true,
    camera: () => ({ pos: [M1, 0.75, -6.6], look: [M1, 0.15, 3], fov: 76 }),
    card: {
      overline: '— devlog #2 —',
      title: 'BACKROOMS',
      lines: ['Exploration en coop à 2 joueurs, dans le navigateur', 'Le niveau -1 arrive bientôt.'],
      from: 0.4,
      to: 5.5,
    },
  },
]

export const TRAILER_DURATION = SHOTS.reduce((total, shot) => total + shot.duration, 0)
