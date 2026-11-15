import * as THREE from 'three'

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

const CROSSFADE_DURATION = 0.25
// Le clip d'origine dure plus longtemps que le saut réel dans le jeu.
const JUMP_TIME_SCALE = 2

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
  // Se hisser sur un rebord : jouée une fois, figée sur sa dernière image
  // (accroupi) jusqu'au fondu vers l'animation suivante
  const ledge = actions.climbledge
  if (ledge) {
    ledge.setLoop(THREE.LoopOnce, 1)
    ledge.clampWhenFinished = true
  }
}

// Bascule vers l'animation demandée avec un fondu enchaîné, seulement si
// elle diffère de celle en cours. Partagé entre le joueur local et les
// joueurs distants : même logique de lecture, seule la source de "quelle
// animation jouer" change (les entrées locales, ou les données reçues du
// réseau).
export function applyAnimation(actions: ActionMap, target: AnimationName, currentRef: AnimationRef) {
  if (target === currentRef.current) return
  const nextAction = actions[target]
  const prevAction = currentRef.current ? actions[currentRef.current] : null
  nextAction?.reset().fadeIn(CROSSFADE_DURATION).play()
  if (nextAction) nextAction.timeScale = target === 'jump' ? JUMP_TIME_SCALE : 1
  prevAction?.fadeOut(CROSSFADE_DURATION)
  currentRef.current = target
}
