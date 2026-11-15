import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import type * as THREE from 'three'
import { getMovementVector } from '../input/movementInput'
import { isCrouching } from '../input/actionInput'
import {
  isPlayerGrounded,
  isForcedCrouch,
  getEyeHeight,
  getCameraBlend,
  getCameraDistance,
  setLocalAnimationName,
  getScriptedMoveOptions,
} from './playerState'
import { getLookState } from '../input/lookInput'
import {
  MODEL_PATH,
  MODEL_SCALE,
  MODEL_ROTATION_Y,
  type AnimationName,
  initAnimation,
  applyAnimation,
} from './characterModelShared'

// Au-delà de cet avancement de la transition vers le viseur, le modèle est masqué
const HIDE_MODEL_BLEND = 0.8
// Caméra plus proche que ça de la tête (mur juste derrière le joueur) : on
// masque aussi le modèle, sinon la caméra filmerait l'intérieur de sa tête.
const HIDE_MODEL_CAMERA_DISTANCE = 0.45

// À changer en 'walk' pour tester l'autre allure — un seul endroit à modifier.
const WALK_ANIMATION: AnimationName = 'run'

// Objet réutilisé chaque frame pour éviter d'en recréer un à chaque appel
const movement = { x: 0, z: 0 }

function pickAnimation(): AnimationName {
  // Déplacement scripté (échelle, rebord) : son animation
  const scripted = getScriptedMoveOptions()?.animation
  if (scripted) return scripted
  if (!isPlayerGrounded()) return 'jump'

  getMovementVector(movement)
  const moving = movement.x !== 0 || movement.z !== 0

  if (isCrouching() || isForcedCrouch()) return moving ? 'crouchwalk' : 'crouch'
  return moving ? WALK_ANIMATION : 'idle'
}

export function CharacterModel() {
  const groupRef = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF(MODEL_PATH)
  const { actions } = useAnimations(animations, groupRef)
  const currentAnimation = useRef<AnimationName | null>(null)

  useEffect(() => {
    initAnimation(actions, currentAnimation)
  }, [actions])

  useFrame(() => {
    const next = pickAnimation()
    applyAnimation(actions, next, currentAnimation)
    const options = getScriptedMoveOptions()
    if (options?.animationTimeScale !== undefined && actions[next]) {
      actions[next].timeScale = options.animationTimeScale
    }
    // Publié pour que NetworkSync puisse l'envoyer à l'autre joueur, sans
    // avoir à recalculer la même logique une seconde fois ailleurs.
    setLocalAnimationName(next)

    if (groupRef.current) {
      // Les pieds restent au sol : le groupe caméra (parent) est à hauteur
      // des yeux, donc on redescend le modèle de cette même hauteur.
      groupRef.current.position.y = -getEyeHeight()
      // Corps tourné vers l'échelle ou le rebord pendant un déplacement
      // scripté, quel que soit le regard (le groupe parent suit le regard)
      const facing = options?.facingYaw
      groupRef.current.rotation.y = facing === undefined ? 0 : facing - getLookState().yaw
      // Caméra quasiment aux yeux du personnage (viseur ouvert) : on masque
      // le modèle plutôt que de voir l'intérieur de son casque.
      groupRef.current.visible =
        getCameraBlend() < HIDE_MODEL_BLEND && getCameraDistance() > HIDE_MODEL_CAMERA_DISTANCE
    }
  })

  return (
    <group ref={groupRef}>
      <primitive object={scene} scale={MODEL_SCALE} rotation={[0, MODEL_ROTATION_Y, 0]} />
    </group>
  )
}
