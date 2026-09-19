import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import * as THREE from 'three'
import { getMovementVector } from '../input/movementInput'
import { getLookState } from '../input/lookInput'
import { consumeJumpRequest, isCrouching } from '../input/actionInput'
import { playFootstep, playLanding } from '../audio/soundManager'
import { ROOM_WIDTH, ROOM_DEPTH, ROOM_HEIGHT } from '../scene/dimensions'

const MOVE_SPEED = 3.2 // unités par seconde
const STANDING_EYE_HEIGHT = 1.6
const CROUCH_EYE_HEIGHT = 0.9
const CROUCH_TRANSITION_SPEED = 10 // vitesse de la transition debout/accroupi
const GRAVITY = 18 // unités/s², plus fort que 9.8 pour un ressenti arcade
const JUMP_VELOCITY = 6.5
const PLAYER_RADIUS = 0.3 // marge de collision avec les murs
const STEP_DISTANCE = 1.6 // distance parcourue entre deux bruits de pas
const FLOOR_Y = -ROOM_HEIGHT / 2

// Objets/refs réutilisés chaque frame pour éviter d'en recréer à chaque appel
const movement = { x: 0, z: 0 }

export function PlayerController() {
  const groupRef = useRef<THREE.Group>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera>(null)
  const eyeHeight = useRef(STANDING_EYE_HEIGHT)
  const verticalVelocity = useRef(0)
  const jumpOffset = useRef(0)
  const stepDistance = useRef(0)
  const wasMoving = useRef(false)

  useFrame((_, delta) => {
    const group = groupRef.current
    const camera = cameraRef.current
    if (!group || !camera) return

    const { yaw, pitch } = getLookState()
    group.rotation.y = yaw
    camera.rotation.x = pitch

    getMovementVector(movement)
    if (movement.x !== 0 || movement.z !== 0) {
      // Le vecteur d'entrée est local (avant/côté par rapport au regard) :
      // on le fait pivoter par yaw pour obtenir un déplacement monde.
      const worldX = movement.x * Math.cos(yaw) + movement.z * Math.sin(yaw)
      const worldZ = -movement.x * Math.sin(yaw) + movement.z * Math.cos(yaw)

      group.position.x += worldX * MOVE_SPEED * delta
      group.position.z += worldZ * MOVE_SPEED * delta

      const halfWidth = ROOM_WIDTH / 2 - PLAYER_RADIUS
      const halfDepth = ROOM_DEPTH / 2 - PLAYER_RADIUS
      group.position.x = THREE.MathUtils.clamp(group.position.x, -halfWidth, halfWidth)
      group.position.z = THREE.MathUtils.clamp(group.position.z, -halfDepth, halfDepth)

      // Pas de bruit de pas en l'air — seulement au sol (debout ou accroupi)
      if (jumpOffset.current === 0) {
        // Un pas immédiat dès le démarrage (sinon il faut attendre
        // STEP_DISTANCE avant d'entendre quoi que ce soit), puis un pas
        // toutes les STEP_DISTANCE unités parcourues — la cadence suit
        // ensuite naturellement la vitesse réelle.
        if (!wasMoving.current) {
          playFootstep()
          stepDistance.current = 0
        }
        wasMoving.current = true

        stepDistance.current += Math.hypot(movement.x, movement.z) * MOVE_SPEED * delta
        while (stepDistance.current >= STEP_DISTANCE) {
          stepDistance.current -= STEP_DISTANCE
          playFootstep()
        }
      } else {
        // En l'air : on repart à zéro pour qu'un atterrissage suivi d'un
        // déplacement redéclenche un pas immédiat, comme un nouveau départ.
        wasMoving.current = false
        stepDistance.current = 0
      }
    } else {
      wasMoving.current = false
      stepDistance.current = 0
    }

    // Transition douce (pas instantanée) entre hauteur debout et accroupie
    const targetEyeHeight = isCrouching() ? CROUCH_EYE_HEIGHT : STANDING_EYE_HEIGHT
    eyeHeight.current = THREE.MathUtils.damp(
      eyeHeight.current,
      targetEyeHeight,
      CROUCH_TRANSITION_SPEED,
      delta,
    )

    // Le saut n'est déclenché que si le joueur est au sol (jumpOffset à 0)
    const jumpRequested = consumeJumpRequest()
    if (jumpRequested && jumpOffset.current === 0) {
      verticalVelocity.current = JUMP_VELOCITY
    }

    if (verticalVelocity.current !== 0 || jumpOffset.current > 0) {
      verticalVelocity.current -= GRAVITY * delta
      jumpOffset.current += verticalVelocity.current * delta
      if (jumpOffset.current <= 0) {
        jumpOffset.current = 0
        verticalVelocity.current = 0
        playLanding()
      }
    }

    group.position.y = FLOOR_Y + eyeHeight.current + jumpOffset.current
  })

  return (
    <group ref={groupRef} position={[0, FLOOR_Y + STANDING_EYE_HEIGHT, 6]}>
      <PerspectiveCamera ref={cameraRef} makeDefault fov={70} near={0.05} />
    </group>
  )
}
