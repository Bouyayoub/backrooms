import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import type * as THREE from 'three'
import { getMovementVector } from '../input/movementInput'
import { isCrouching } from '../input/actionInput'
import { isPlayerGrounded, getEyeHeight, getCameraBlend } from './playerState'

const MODEL_PATH = '/models/character/character.glb'
const CROSSFADE_DURATION = 0.25
// Le clip d'origine dure plus longtemps que le saut réel dans le jeu.
const JUMP_TIME_SCALE = 2
// Au-delà de cet avancement de la transition vers le viseur, le modèle est masqué
const HIDE_MODEL_BLEND = 0.8

// Le personnage mesurait ~1,1 unité (la moitié de la porte, 2.2) — ×1.6 vise
// une taille humaine réaliste (~1,75). Ajuste ce facteur à l'œil si besoin.
const MODEL_SCALE = 1.8

// Toutes les animations exportées de Blender sont orientées 90° vers la
// droite par rapport à l'avant attendu (-Z) — corrigé ici plutôt que dans
// Blender puisque le décalage est le même sur tous les clips. Si le
// personnage se retrouve tourné dans le mauvais sens, inverse le signe.
const MODEL_ROTATION_Y = Math.PI / 2

// À changer en 'run' pour tester l'autre allure — un seul endroit à modifier.
const WALK_ANIMATION: AnimationName = 'run'

type AnimationName = 'idle' | 'walk' | 'run' | 'jump' | 'crouch' | 'crouchwalk'

// Objet réutilisé chaque frame pour éviter d'en recréer un à chaque appel
const movement = { x: 0, z: 0 }

function pickAnimation(): AnimationName {
  if (!isPlayerGrounded()) return 'jump'

  getMovementVector(movement)
  const moving = movement.x !== 0 || movement.z !== 0

  if (isCrouching()) return moving ? 'crouchwalk' : 'crouch'
  return moving ? WALK_ANIMATION : 'idle'
}

export function CharacterModel() {
  const groupRef = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF(MODEL_PATH)
  const { actions } = useAnimations(animations, groupRef)
  const currentAnimation = useRef<AnimationName | null>(null)

  useEffect(() => {
    const idle = actions.idle
    idle?.reset().play()
    currentAnimation.current = 'idle'
  }, [actions])

  useFrame(() => {
    const next = pickAnimation()
    if (next !== currentAnimation.current) {
      const nextAction = actions[next]
      const prevAction = currentAnimation.current ? actions[currentAnimation.current] : null
      nextAction?.reset().fadeIn(CROSSFADE_DURATION).play()
      if (nextAction) nextAction.timeScale = next === 'jump' ? JUMP_TIME_SCALE : 1
      prevAction?.fadeOut(CROSSFADE_DURATION)
      currentAnimation.current = next
    }

    if (groupRef.current) {
      // Les pieds restent au sol : le groupe caméra (parent) est à hauteur
      // des yeux, donc on redescend le modèle de cette même hauteur.
      groupRef.current.position.y = -getEyeHeight()
      // Caméra quasiment aux yeux du personnage (viseur ouvert) : on masque
      // le modèle plutôt que de voir l'intérieur de son casque.
      groupRef.current.visible = getCameraBlend() < HIDE_MODEL_BLEND
    }
  })

  return (
    <group ref={groupRef}>
      <primitive object={scene} scale={MODEL_SCALE} rotation={[0, MODEL_ROTATION_Y, 0]} />
    </group>
  )
}

useGLTF.preload(MODEL_PATH)
