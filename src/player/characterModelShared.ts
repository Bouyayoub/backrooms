import * as THREE from 'three'
import { CAMERA_CLIP_SPEED } from '../photo/heldCameraPose'

export const MODEL_PATH = '/models/character/character.glb'

export type AnimationName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'crouch'
  | 'crouchwalk'
  // Mixamo, reciblées et ajoutées à character.glb : monter / descendre une
  // échelle (boucle sur place), se hisser sur un rebord (une seule fois)
  | 'climbladder'
  | 'climbledge'
  // Mixamo, ajoutées le 2026-11-15 (voir tools/retarget-mixamo.mjs) :
  // nage (avancer / sur place), atterrissages après une chute, levier
  // (poignée de disjoncteur), bouton sur un pupitre, pousser une caisse
  // (et lâcher), assis sur un banc, assis bas (toboggan), ramper sur le
  // ventre, reculer assis sur les mains
  | 'swim'
  | 'treadwater'
  | 'land'
  | 'hardland'
  | 'pulllever'
  | 'pushbutton'
  | 'push'
  | 'pushstop'
  | 'sitidle'
  | 'sitdodge'
  | 'lowcrawl'
  | 'crawlback'
  // Mixamo « Texting While Standing », ajoutée le 2026-11-17 : début du clip
  // (sortir l'appareil photo, mains immobiles devant soi) et fin (le ranger).
  // L'appareil 3D est posé entre les mains par src/photo/heldCamera.ts
  | 'takephoto'
  | 'putawaycamera'

// Clips joués une seule fois, figés sur leur dernière image jusqu'au fondu
// vers l'animation suivante
const ONCE_ANIMATIONS: AnimationName[] = ['climbledge', 'land', 'hardland', 'pulllever', 'pushbutton', 'pushstop', 'sitdodge', 'takephoto', 'putawaycamera']

// Fondu plus long vers ces animations : changement de posture plus ample
// (s'asseoir, se mettre à plat ventre, entrer dans l'eau)
const SLOW_CROSSFADE: Partial<Record<AnimationName, number>> = {
  sitidle: 0.45,
  sitdodge: 0.35,
  lowcrawl: 0.4,
  crawlback: 0.4,
  swim: 0.4,
  treadwater: 0.4,
}

const CROSSFADE_DURATION = 0.25
// Vitesse de lecture propre à certains clips (joueur local ET distant) : le
// clip d'origine du saut dure plus longtemps que le saut réel dans le jeu,
// sortir l'appareil photo doit être assez vif
const CLIP_TIME_SCALE: Partial<Record<AnimationName, number>> = {
  jump: 2,
  takephoto: CAMERA_CLIP_SPEED,
  putawaycamera: CAMERA_CLIP_SPEED,
}

// Le personnage mesurait ~1,1 unité (la moitié de la porte, 2.2) — ×1.8 vise
// une taille humaine réaliste. Ajuste ce facteur à l'œil si besoin.
export const MODEL_SCALE = 1.8

// Toutes les animations exportées de Blender sont orientées 90° vers la
// droite par rapport à l'avant attendu (-Z) — corrigé ici plutôt que dans
// Blender puisque le décalage est le même sur tous les clips.
export const MODEL_ROTATION_Y = Math.PI / 2

type ActionMap = Record<string, THREE.AnimationAction | null>
type AnimationRef = { current: AnimationName | null }

// Fixe l'animation de départ sans fondu (sinon le personnage apparaîtrait en
// train de "fondre" depuis rien pendant la première fraction de seconde).
export function initAnimation(
  actions: ActionMap,
  currentRef: AnimationRef,
  initial: AnimationName = 'idle',
) {
  actions[initial]?.reset().play()
  currentRef.current = initial
  // Se hisser sur un rebord, atterrir, tirer un levier... : jouées une fois,
  // figées sur leur dernière image jusqu'au fondu vers l'animation suivante
  for (const name of ONCE_ANIMATIONS) {
    const action = actions[name]
    if (!action) continue
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
  }
}

// Bascule vers l'animation demandée avec un fondu enchaîné, seulement si
// elle diffère de celle en cours. Partagé entre le joueur local et les
// joueurs distants : même logique de lecture, seule la source de "quelle
// animation jouer" change (les entrées locales, ou les données reçues du
// réseau).
export function applyAnimation(
  actions: ActionMap,
  target: AnimationName,
  currentRef: AnimationRef,
  // Vitesse de lecture imposée (négative = à l'envers), appliquée à chaque
  // frame ; absente = vitesse normale
  timeScale?: number,
) {
  const nextAction = actions[target]
  if (target !== currentRef.current) {
    const prevAction = currentRef.current ? actions[currentRef.current] : null
    // Fondu lent pour entrer dans une posture ample, ou pour en sortir
    const fade = Math.max(
      SLOW_CROSSFADE[target] ?? CROSSFADE_DURATION,
      currentRef.current ? (SLOW_CROSSFADE[currentRef.current] ?? CROSSFADE_DURATION) : 0,
    )
    nextAction?.reset().fadeIn(fade).play()
    if (nextAction) {
      nextAction.timeScale = CLIP_TIME_SCALE[target] ?? 1
      // Clip joué une fois, à l'envers (relever un levier) : il part de la fin
      if (timeScale !== undefined && timeScale < 0 && nextAction.loop === THREE.LoopOnce) {
        nextAction.time = nextAction.getClip().duration
      }
    }
    prevAction?.fadeOut(fade)
    currentRef.current = target
  }
  // Sans vitesse imposée : la vitesse normale du clip (sinon une vitesse
  // imposée juste avant, en pataugeant par exemple, resterait en place)
  if (nextAction) nextAction.timeScale = timeScale ?? CLIP_TIME_SCALE[target] ?? 1
}
