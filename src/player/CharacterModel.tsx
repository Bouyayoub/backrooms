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
  getControlOverride,
  getBodyFacingYaw,
  getLocomotion,
  isWading,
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
import {
  SWIM_ANIMATION_SPEED,
  CRAWL_ANIMATION_SPEED,
  CRAWL_BACK_ANIMATION_SPEED,
  WADE_SPEED_FACTOR,
  WADE_CROUCH_SPEED_FACTOR,
} from './locomotionConfig'
import { cancelCameraPutAway, isCameraPoseShown, isPuttingAwayCamera } from '../photo/photoState'
import { HeldCameraMesh } from '../photo/HeldCamera'
import { CAMERA_CLIP_SPEED, cameraClipSpeedup, updateHeldCamera } from '../photo/heldCameraPose'
import { ChestFlashlightMesh, localBeam, placeChestFlashlight, useChestFlashlight } from '../flashlight/chestFlashlight'
import { beamPower, hasFlashlight } from '../flashlight/flashlightState'

// Au-delà de cet avancement de la transition vers le viseur, le modèle est masqué
const HIDE_MODEL_BLEND = 0.8
// Caméra plus proche que ça de la tête (mur juste derrière le joueur) : on
// masque aussi le modèle, sinon la caméra filmerait l'intérieur de sa tête.
const HIDE_MODEL_CAMERA_DISTANCE = 0.45

// À changer en 'walk' pour tester l'autre allure — un seul endroit à modifier.
const WALK_ANIMATION: AnimationName = 'run'

// Objet réutilisé chaque frame pour éviter d'en recréer un à chaque appel
const movement = { x: 0, z: 0 }

// Animation à jouer, et sa vitesse de lecture si elle est imposée
const picked: { name: AnimationName; timeScale: number | undefined } = { name: 'idle', timeScale: undefined }

function pickAnimation() {
  picked.timeScale = undefined
  // Déplacement scripté (échelle, rebord, levier...) : son animation
  const scripted = getScriptedMoveOptions()
  if (scripted?.animation) {
    picked.name = scripted.animation
    picked.timeScale = scripted.animationTimeScale
    return picked
  }
  // Objet qui a pris la main (caisse poussée, banc)
  const override = getControlOverride()
  if (override) {
    picked.name = override.animation
    picked.timeScale = override.animationTimeScale
    return picked
  }

  getMovementVector(movement)
  const moving = movement.x !== 0 || movement.z !== 0
  const locomotion = getLocomotion()
  if (locomotion === 'swim') {
    picked.name = moving ? 'swim' : 'treadwater'
    if (moving) picked.timeScale = SWIM_ANIMATION_SPEED
    return picked
  }
  if (locomotion === 'crawl') {
    // En reculant : assis sur les mains, face à ce qu'on fuit. Immobile :
    // la pose de reptation figée
    const backward = movement.z > 0.3
    picked.name = backward ? 'crawlback' : 'lowcrawl'
    picked.timeScale = !moving ? 0 : backward ? CRAWL_BACK_ANIMATION_SPEED : CRAWL_ANIMATION_SPEED
    return picked
  }
  if (!isPlayerGrounded()) {
    picked.name = 'jump'
    return picked
  }
  // Viseur ouvert : le personnage sort son appareil photo et le garde devant
  // lui (debout, immobile : voir cameraPoseAllowed dans photoState)
  if (isCameraPoseShown()) {
    picked.name = 'takephoto'
    picked.timeScale = CAMERA_CLIP_SPEED * cameraClipSpeedup()
    return picked
  }
  // Viseur refermé : il le range, sauf s'il repart aussitôt
  if (isPuttingAwayCamera()) {
    if (moving) {
      cancelCameraPutAway()
    } else {
      picked.name = 'putawaycamera'
      picked.timeScale = CAMERA_CLIP_SPEED * cameraClipSpeedup()
      return picked
    }
  }
  // Dans l'eau peu profonde, on avance moins vite : l'animation aussi
  const wading = isWading()
  if (isCrouching() || isForcedCrouch()) {
    picked.name = moving ? 'crouchwalk' : 'crouch'
    if (moving && wading) picked.timeScale = WADE_CROUCH_SPEED_FACTOR
    return picked
  }
  picked.name = moving ? WALK_ANIMATION : 'idle'
  if (moving && wading) picked.timeScale = WADE_SPEED_FACTOR
  return picked
}

export function CharacterModel() {
  const groupRef = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF(MODEL_PATH)
  const { actions } = useAnimations(animations, groupRef)
  const currentAnimation = useRef<AnimationName | null>(null)
  const heldCameraRef = useRef<THREE.Group>(null)
  const chestLamp = useChestFlashlight()

  useEffect(() => {
    initAnimation(actions, currentAnimation)
  }, [actions])

  useFrame(({ clock }) => {
    const { name, timeScale } = pickAnimation()
    applyAnimation(actions, name, currentAnimation, timeScale)
    // Publié pour que NetworkSync puisse l'envoyer à l'autre joueur, sans
    // avoir à recalculer la même logique une seconde fois ailleurs.
    setLocalAnimationName(name)
    // Appareil photo entre les mains (après la mise à jour des animations)
    updateHeldCamera(heldCameraRef.current, scene, actions, currentAnimation.current)
    // Lampe torche sur la poitrine (niveau -2), vitre allumée avec le faisceau
    placeChestFlashlight(chestLamp.ref.current, scene, hasFlashlight(), localBeam)
    if (chestLamp.material.current) chestLamp.material.current.emissiveIntensity = 3 * beamPower(clock.elapsedTime)

    if (groupRef.current) {
      // Les pieds restent au sol : le groupe caméra (parent) est à hauteur
      // des yeux, donc on redescend le modèle de cette même hauteur.
      groupRef.current.position.y = -getEyeHeight()
      // Corps tourné vers l'échelle, le levier, la caisse... pendant un
      // déplacement scripté ou un contrôle délégué, quel que soit le regard
      // (le groupe parent suit le regard)
      const facing = getBodyFacingYaw()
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
      <HeldCameraMesh ref={heldCameraRef} />
      <ChestFlashlightMesh ref={chestLamp.ref} onMaterial={chestLamp.onMaterial} />
    </group>
  )
}
