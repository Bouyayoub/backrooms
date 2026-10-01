import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import * as THREE from 'three'
import { getMovementVector } from '../input/movementInput'
import { getLookState } from '../input/lookInput'
import { consumeJumpRequest, isCrouching } from '../input/actionInput'
import { playFootstep, playLanding } from '../audio/soundManager'
import { resolveCollisions, clampHeadHeight } from '../scene/colliders'
import { playerPosition, setPlayerGrounded, setEyeHeight, setCameraBlend } from './playerState'
import { isGalleryOpen, isViewfinderOpen } from '../photo/photoState'
import { isBoardOpen } from '../board/boardState'
import { isPhoneMenuOpen } from '../network/phoneState'
import { CharacterModel } from './CharacterModel'
import { ROOM_WIDTH, ROOM_HEIGHT, EXISTING_ZONE_OFFSET_Z } from '../scene/dimensions'
import { checkZoneUnlocks, getWalkableZBounds, getCurrentZoneBounds } from '../scene/zoneState'

const MOVE_SPEED = 3.2 // unités par seconde
const STANDING_EYE_HEIGHT = 1.6
const CROUCH_EYE_HEIGHT = 0.9
const CROUCH_TRANSITION_SPEED = 10 // vitesse de la transition debout/accroupi
const GRAVITY = 18 // unités/s², plus fort que 9.8 pour un ressenti arcade
const JUMP_VELOCITY = 6.5
export const PLAYER_RADIUS = 0.3 // marge de collision avec les murs, et avec l'autre joueur
const HEAD_CLEARANCE = 0.15 // marge entre les yeux et le sommet de la tête, pour les linteaux
const STEP_DISTANCE = 1.6 // distance parcourue entre deux bruits de pas
const FLOOR_Y = -ROOM_HEIGHT / 2
// Caméra troisième personne : reculée (+Z) et surélevée (+Y) par rapport à
// l'origine du groupe joueur, plutôt que collée à l'intérieur de la tête.
const CAMERA_BACK_OFFSET = 1.8
const CAMERA_UP_OFFSET = 0.4
// Distance minimale gardée entre la caméra et un mur. Les murs n'affichent
// leur texture que vus de l'intérieur (BackSide) : si la caméra troisième
// personne finissait dehors (joueur collé à la paroi), le mur deviendrait
// invisible depuis ce côté-là, laissant "voir à travers".
const CAMERA_WALL_MARGIN = 0.25
// Vitesse d'amortissement du repli anti-mur de la caméra : sans lissage, la
// position évitant les murs est recalculée à neuf chaque frame et peut
// sauter brusquement quand la caméra (qui pivote autour du joueur selon le
// regard) frôle la bordure d'un obstacle proche, comme les murets.
const CAMERA_COLLISION_DAMP_SPEED = 14
const THIRD_PERSON_FOV = 70
// Viseur ouvert : la caméra passe aux yeux du personnage, avec un léger zoom
const VIEWFINDER_FOV = 45
const CAMERA_BLEND_SPEED = 12 // vitesse de la transition troisième personne <-> viseur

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
  const cameraBlend = useRef(0)
  const cameraOffsetX = useRef(0)
  const cameraOffsetZ = useRef(CAMERA_BACK_OFFSET)

  useFrame((_, delta) => {
    const group = groupRef.current
    const camera = cameraRef.current
    if (!group || !camera) return

    const { yaw, pitch } = getLookState()
    group.rotation.y = yaw
    camera.rotation.x = pitch

    // Viseur ouvert : la caméra glisse de derrière le personnage jusqu'à ses
    // yeux (origine du groupe) en zoomant, et le joueur devient immobile.
    const viewfinder = isViewfinderOpen()
    cameraBlend.current = THREE.MathUtils.damp(
      cameraBlend.current,
      viewfinder ? 1 : 0,
      CAMERA_BLEND_SPEED,
      delta,
    )
    const blend = cameraBlend.current
    // X/Y/Z sont tous fixés plus bas (après résolution des collisions
    // caméra, et après que group.position.y intègre le saut en cours).
    const targetUpOffset = THREE.MathUtils.lerp(CAMERA_UP_OFFSET, 0, blend)
    const targetBackOffset = THREE.MathUtils.lerp(CAMERA_BACK_OFFSET, 0, blend)
    const fov = THREE.MathUtils.lerp(THIRD_PERSON_FOV, VIEWFINDER_FOV, blend)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    setCameraBlend(blend)

    // La galerie, le tableau et le téléphone couvrent l'écran : le joueur
    // doit rester en place derrière
    const immobile = viewfinder || isGalleryOpen() || isBoardOpen() || isPhoneMenuOpen()
    if (immobile) {
      movement.x = 0
      movement.z = 0
    } else {
      getMovementVector(movement)
    }
    if (movement.x !== 0 || movement.z !== 0) {
      // Le vecteur d'entrée est local (avant/côté par rapport au regard) :
      // on le fait pivoter par yaw pour obtenir un déplacement monde.
      const worldX = movement.x * Math.cos(yaw) + movement.z * Math.sin(yaw)
      const worldZ = -movement.x * Math.sin(yaw) + movement.z * Math.cos(yaw)

      group.position.x += worldX * MOVE_SPEED * delta
      group.position.z += worldZ * MOVE_SPEED * delta

      // Vérifié avant le clamp ci-dessous : si le joueur vient d'atteindre la
      // frontière de la zone suivante, elle se débloque et les bornes
      // praticables s'élargissent dans la foulée, sans à-coup d'un frame à
      // l'autre.
      checkZoneUnlocks({ x: group.position.x, z: group.position.z })

      const halfWidth = ROOM_WIDTH / 2 - PLAYER_RADIUS
      const zBounds = getWalkableZBounds()
      group.position.x = THREE.MathUtils.clamp(group.position.x, -halfWidth, halfWidth)
      group.position.z = THREE.MathUtils.clamp(
        group.position.z,
        zBounds.minZ + PLAYER_RADIUS,
        zBounds.maxZ - PLAYER_RADIUS,
      )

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
    const jumpPressed = consumeJumpRequest()
    if (jumpPressed && !immobile && jumpOffset.current === 0) {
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

    // Toujours résolu, même sans déplacement horizontal (les murs internes
    // n'ont pas besoin qu'on bouge pour nous repousser). En l'air, un
    // linteau bloque comme un mur plein — au sol, on passe librement dessous.
    const resolved = resolveCollisions(group.position.x, group.position.z, PLAYER_RADIUS, jumpOffset.current > 0)
    group.position.x = resolved.x
    group.position.z = resolved.z

    // Complète la poussée ci-dessus pour le cas où le joueur est déjà pile
    // centré sous l'obstacle (saut sur place) : la tête se cogne au plafond
    // bas plutôt que de continuer à monter au travers.
    const proposedHeadY = FLOOR_Y + eyeHeight.current + jumpOffset.current + HEAD_CLEARANCE
    const clampedHeadY = clampHeadHeight(group.position.x, group.position.z, PLAYER_RADIUS, proposedHeadY)
    if (clampedHeadY < proposedHeadY) {
      jumpOffset.current -= proposedHeadY - clampedHeadY
      if (verticalVelocity.current > 0) verticalVelocity.current = 0
    }

    group.position.y = FLOOR_Y + eyeHeight.current + jumpOffset.current

    // Ramène la caméra troisième personne vers le joueur si sa position
    // cible (reculée de targetBackOffset derrière lui) finirait dehors de la
    // zone actuelle du joueur ou dans un obstacle — sinon, collé à un mur,
    // la caméra le traverserait et on verrait au travers depuis l'extérieur.
    let desiredLocalX = 0
    let desiredLocalZ = targetBackOffset
    if (targetBackOffset > 0.001) {
      const worldOffsetX = targetBackOffset * Math.sin(yaw)
      const worldOffsetZ = targetBackOffset * Math.cos(yaw)

      const halfWidth = ROOM_WIDTH / 2 - CAMERA_WALL_MARGIN
      // Bornes de la zone où le joueur se trouve réellement (pas l'union de
      // toutes les zones débloquées) : la caméra doit rester bloquée par une
      // frontière franchissable (ex: le mur secret) tant que le joueur n'a
      // pas lui-même traversé de l'autre côté.
      const zBounds = getCurrentZoneBounds(group.position.z)
      let camWorldX = THREE.MathUtils.clamp(group.position.x + worldOffsetX, -halfWidth, halfWidth)
      let camWorldZ = THREE.MathUtils.clamp(
        group.position.z + worldOffsetZ,
        zBounds.minZ + CAMERA_WALL_MARGIN,
        zBounds.maxZ - CAMERA_WALL_MARGIN,
      )
      const pushed = resolveCollisions(camWorldX, camWorldZ, CAMERA_WALL_MARGIN, false)
      camWorldX = pushed.x
      camWorldZ = pushed.z

      const clampedOffsetX = camWorldX - group.position.x
      const clampedOffsetZ = camWorldZ - group.position.z
      // Inverse de la rotation par yaw utilisée ci-dessus, pour repasser du
      // monde vers l'espace local de la caméra (enfant du groupe joueur).
      desiredLocalX = clampedOffsetX * Math.cos(yaw) - clampedOffsetZ * Math.sin(yaw)
      desiredLocalZ = clampedOffsetX * Math.sin(yaw) + clampedOffsetZ * Math.cos(yaw)
    }
    cameraOffsetX.current = THREE.MathUtils.damp(cameraOffsetX.current, desiredLocalX, CAMERA_COLLISION_DAMP_SPEED, delta)
    cameraOffsetZ.current = THREE.MathUtils.damp(cameraOffsetZ.current, desiredLocalZ, CAMERA_COLLISION_DAMP_SPEED, delta)
    camera.position.x = cameraOffsetX.current
    camera.position.z = cameraOffsetZ.current

    // Empêche la caméra de dépasser le plafond pendant un saut : le décalage
    // vers le haut (CAMERA_UP_OFFSET) s'ajoute à group.position.y, qui inclut
    // déjà jumpOffset — sans ce clamp, au sommet d'un saut, la caméra pouvait
    // finir au-dessus du plafond et se retrouver à voir sa face du dessus,
    // de tout près (l'effet de "triangle blanc géant" observé).
    const maxCameraY = ROOM_HEIGHT / 2 - CAMERA_WALL_MARGIN
    camera.position.y = Math.min(targetUpOffset, maxCameraY - group.position.y)

    setPlayerGrounded(jumpOffset.current === 0)
    setEyeHeight(eyeHeight.current)
    playerPosition.copy(group.position)
  })

  return (
    <group ref={groupRef} position={[0, FLOOR_Y + STANDING_EYE_HEIGHT, 6 + EXISTING_ZONE_OFFSET_Z]}>
      <PerspectiveCamera
        ref={cameraRef}
        makeDefault
        fov={70}
        near={0.05}
        // Le brouillard cache de toute façon tout au-delà de 22 — au lieu de
        // laisser Three.js traiter (et tenter d'afficher) des objets bien
        // plus loin que ce qu'on peut voir, sa valeur par défaut (2000).
        far={30}
        position={[0, CAMERA_UP_OFFSET, CAMERA_BACK_OFFSET]}
      />
      <CharacterModel />
    </group>
  )
}
