import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import * as THREE from 'three'
import { getMovementVector } from '../input/movementInput'
import { getLookState } from '../input/lookInput'
import { consumeJumpRequest, isCrouching } from '../input/actionInput'
import { playFootstep, playLanding } from '../audio/soundManager'
import { resolveCollisions, clampHeadHeight, castCameraRay } from '../scene/colliders'
import {
  playerPosition,
  setPlayerGrounded,
  setEyeHeight,
  setCameraBlend,
  setForcedCrouch,
  setCameraDistance,
  consumeTeleport,
  isScriptedMoveActive,
  stepScriptedMove,
  requestScriptedMove,
} from './playerState'
import { buildLedgeClimb } from './climbLedgeMotion'
import { isGalleryOpen, isViewfinderOpen } from '../photo/photoState'
import { isBoardOpen } from '../board/boardState'
import { isPhoneMenuOpen } from '../network/phoneState'
import { isKeypadOpen } from '../gameplay/elevatorState'
import { CharacterModel } from './CharacterModel'
import { FLOOR_Y } from '../scene/dimensions'
import { groundHeightAt, isGroundBlocking, ceilingHeightAt } from '../scene/ground'
import { START_POINT } from '../debug/debugStart'
import { getDeathPhase, isPlayerLocked } from '../death/deathState'
import { checkZoneUnlocks, isInsideUnlockedZones } from '../scene/zoneState'

const MOVE_SPEED = 3.2 // unités par seconde
const STANDING_EYE_HEIGHT = 1.6
const CROUCH_EYE_HEIGHT = 0.9
const CROUCH_TRANSITION_SPEED = 10 // vitesse de la transition debout/accroupi
const GRAVITY = 18 // unités/s², plus fort que 9.8 pour un ressenti arcade
const JUMP_VELOCITY = 6.5
export const PLAYER_RADIUS = 0.3 // marge de collision avec les murs, et avec l'autre joueur
const HEAD_CLEARANCE = 0.15 // marge entre les yeux et le sommet de la tête, pour les linteaux
const STEP_DISTANCE = 1.6 // distance parcourue entre deux bruits de pas
// SOL À HAUTEUR VARIABLE (voir scene/ground) : marche la plus haute qu'on
// monte sans sauter, et la plus basse qu'on descend en restant collé au sol
// (au-delà, on tombe). En l'air, on ne se pose que sur ce qui est sous les
// pieds (petite tolérance).
const STEP_UP = 0.35
const STEP_DOWN = 0.35
const AIR_STEP = 0.1
// Lissage de la hauteur affichée quand le joueur monte ou descend une marche
// d'un coup : la caméra suit en douceur au lieu de sauter
const STEP_SMOOTH_SPEED = 20
// Caméra troisième personne : reculée (+Z) et surélevée (+Y) par rapport à
// l'origine du groupe joueur, plutôt que collée à l'intérieur de la tête.
const CAMERA_BACK_OFFSET = 1.8
const CAMERA_UP_OFFSET = 0.4
const THIRD_PERSON_FOV = 70
// Viseur ouvert : la caméra passe aux yeux du personnage, avec un léger zoom
const VIEWFINDER_FOV = 45
const CAMERA_BLEND_SPEED = 12 // vitesse de la transition troisième personne <-> viseur
// Caméra contre les murs : distance gardée entre la caméra et un obstacle,
// et vitesse à laquelle elle se recule une fois la voie libre (elle
// avance, elle, instantanément : on ne doit jamais voir à travers un mur).
const CAMERA_WALL_MARGIN = 0.2
const CAMERA_RETURN_SPEED = 8

// Le joueur est un cercle de rayon PLAYER_RADIUS : il tient sur une
// plateforme tant qu'un bout de ce cercle est dessus (il ne tombe pas dès
// que son centre passe le bord), et bute contre un bloc dès que ce cercle
// le touche. Ces points d'échantillon couvrent le cercle (centre + 8 points
// du bord).
const DIAGONAL = PLAYER_RADIUS * Math.SQRT1_2
const FOOT_SAMPLES: [number, number][] = [
  [0, 0],
  [PLAYER_RADIUS, 0],
  [-PLAYER_RADIUS, 0],
  [0, PLAYER_RADIUS],
  [0, -PLAYER_RADIUS],
  [DIAGONAL, DIAGONAL],
  [DIAGONAL, -DIAGONAL],
  [-DIAGONAL, DIAGONAL],
  [-DIAGONAL, -DIAGONAL],
]

// Sol qui porte le joueur en (x, z) : le plus haut sous l'un des points du
// cercle, sans dépasser maxY (ce qu'il peut atteindre)
function supportHeight(x: number, z: number, maxY: number) {
  let support = -Infinity
  for (const [dx, dz] of FOOT_SAMPLES) support = Math.max(support, groundHeightAt(x + dx, z + dz, maxY))
  return support
}

// SE HISSER SUR UN REBORD : touche saut face à un bloc trop haut pour être
// sauté (entre CLIMB_MIN et CLIMB_MAX au-dessus des pieds) mais dont le
// dessus est libre. Le bord est cherché devant le joueur, jusqu'à
// CLIMB_REACH ; la trajectoire est calée sur sa distance (climbLedgeMotion).
const CLIMB_MIN = 1.0
const CLIMB_MAX = 1.9
const CLIMB_REACH = 0.75
const EDGE_SEARCH_STEP = 0.05

function tryStartLedgeClimb(x: number, z: number, yaw: number, feet: number) {
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  // Premier point devant le joueur où le sol dépasse une marche
  let edge = -1
  let top = feet
  for (let d = PLAYER_RADIUS - 0.05; d <= CLIMB_REACH; d += EDGE_SEARCH_STEP) {
    const ground = groundHeightAt(x + fx * d, z + fz * d)
    if (ground - feet > STEP_UP) {
      edge = d - EDGE_SEARCH_STEP / 2
      top = ground
      break
    }
  }
  const height = top - feet
  if (edge < 0 || !(height > CLIMB_MIN && height <= CLIMB_MAX)) return false

  const climb = buildLedgeClimb(x, z, yaw, feet, edge, top)
  // L'arrivée : un dessus plat à la même hauteur, sans obstacle ni plafond bas
  const endX = x + fx * climb.standDistance
  const endZ = z + fz * climb.standDistance
  const headTop = top + STANDING_EYE_HEIGHT + HEAD_CLEARANCE
  if (Math.abs(supportHeight(endX, endZ, top + 0.05) - top) > 0.05) return false
  if (isBodyBlocked(endX, endZ, top + STEP_UP, headTop)) return false
  if (ceilingHeightAt(endX, endZ) < top + CROUCH_EYE_HEIGHT + HEAD_CLEARANCE) return false
  if (!isInsideUnlockedZones(endX, endZ)) return false
  const free = resolveCollisions(endX, endZ, PLAYER_RADIUS, headTop)
  if (Math.hypot(free.x - endX, free.z - endZ) > 0.01) return false

  requestScriptedMove(climb.points, climb.duration, climb.options)
  return true
}

// Une surface trop haute pour être enjambée occupe-t-elle le corps du joueur
// (de stepTop jusqu'au sommet de sa tête) s'il se tenait en (x, z) ?
function isBodyBlocked(x: number, z: number, stepTop: number, headTop: number) {
  for (const [dx, dz] of FOOT_SAMPLES) if (isGroundBlocking(x + dx, z + dz, stepTop, headTop)) return true
  return false
}

// Objets/refs réutilisés chaque frame pour éviter d'en recréer à chaque appel
const movement = { x: 0, z: 0 }
const cameraTarget = { x: 0, y: 0, z: 0 }

export function PlayerController() {
  const groupRef = useRef<THREE.Group>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera>(null)
  const eyeHeight = useRef(STANDING_EYE_HEIGHT)
  const verticalVelocity = useRef(0)
  // Hauteur des pieds (monde), et au sol ou non
  const feetY = useRef(FLOOR_Y)
  const grounded = useRef(true)
  // Hauteur des pieds affichée (lissée sur les marches)
  const displayFeetY = useRef(FLOOR_Y)
  const stepDistance = useRef(0)
  const wasMoving = useRef(false)
  const cameraBlend = useRef(0)
  // Part (0 à 1) de la distance normale de la caméra effectivement utilisée
  const cameraReach = useRef(1)

  useFrame((_, delta) => {
    const group = groupRef.current
    const camera = cameraRef.current
    if (!group || !camera) return

    // Réapparition : on repart debout, au sol, à la position demandée
    const teleport = consumeTeleport()
    if (teleport) {
      group.position.x = teleport.x
      group.position.z = teleport.z
      eyeHeight.current = STANDING_EYE_HEIGHT
      // Posé sur le sol le plus haut à cet endroit
      const ground = supportHeight(teleport.x, teleport.z, Infinity)
      feetY.current = Number.isFinite(ground) ? ground : FLOOR_Y
      displayFeetY.current = feetY.current
      grounded.current = true
      verticalVelocity.current = 0
      cameraReach.current = 1
    }

    const { yaw, pitch } = getLookState()
    group.rotation.y = yaw
    camera.rotation.x = pitch

    // Viseur ouvert : la caméra glisse de derrière le personnage jusqu'à ses
    // yeux (origine du groupe) en zoomant, et le joueur devient immobile.
    // Jumpscare : passage instantané aux yeux, face au monstre.
    const viewfinder = isViewfinderOpen()
    const jumpscare = getDeathPhase() === 'jumpscare' && isPlayerLocked()
    cameraBlend.current = jumpscare
      ? 1
      : THREE.MathUtils.damp(cameraBlend.current, viewfinder ? 1 : 0, CAMERA_BLEND_SPEED, delta)
    const blend = cameraBlend.current
    const fov = THREE.MathUtils.lerp(THIRD_PERSON_FOV, VIEWFINDER_FOV, blend)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    setCameraBlend(blend)

    // La galerie, le tableau et le téléphone couvrent l'écran : le joueur
    // doit rester en place derrière
    // Pendant un déplacement scripté (échelle) aussi
    const immobile =
      viewfinder ||
      isGalleryOpen() ||
      isBoardOpen() ||
      isPhoneMenuOpen() ||
      isKeypadOpen() ||
      isPlayerLocked() ||
      isScriptedMoveActive()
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

      const previousX = group.position.x
      const previousZ = group.position.z
      group.position.x += worldX * MOVE_SPEED * delta
      group.position.z += worldZ * MOVE_SPEED * delta

      // Vérifié avant le test ci-dessous : si le joueur vient d'atteindre la
      // frontière de la zone suivante, elle se débloque dans la foulée, sans
      // à-coup d'un frame à l'autre.
      checkZoneUnlocks({ x: group.position.x, z: group.position.z })

      // Le centre du joueur doit rester dans les zones débloquées (les murs
      // eux-mêmes sont des colliders, voir RoomShell). Si le déplacement en
      // sort, on annule un seul axe d'abord pour pouvoir glisser le long de
      // la frontière plutôt que s'y coller. Déjà dehors (repoussé par un
      // collider, par exemple) : on laisse bouger pour ne jamais bloquer.
      if (
        isInsideUnlockedZones(previousX, previousZ) &&
        !isInsideUnlockedZones(group.position.x, group.position.z)
      ) {
        if (isInsideUnlockedZones(previousX, group.position.z)) {
          group.position.x = previousX
        } else if (isInsideUnlockedZones(group.position.x, previousZ)) {
          group.position.z = previousZ
        } else {
          group.position.x = previousX
          group.position.z = previousZ
        }
      }

      // Même principe contre une surface trop haute pour être enjambée
      // (bord d'une plateforme, paroi d'un bassin vue d'en bas) : on annule
      // un axe pour glisser le long, ou les deux. Au sol, on monte seul une
      // marche de STEP_UP ; en l'air, presque rien (il faut passer au-dessus).
      const stepTop = feetY.current + (grounded.current ? STEP_UP : AIR_STEP)
      const headTop = feetY.current + eyeHeight.current + HEAD_CLEARANCE
      const blocked = (x: number, z: number) => isBodyBlocked(x, z, stepTop, headTop)
      if (blocked(group.position.x, group.position.z) && !blocked(previousX, previousZ)) {
        if (!blocked(previousX, group.position.z)) {
          group.position.x = previousX
        } else if (!blocked(group.position.x, previousZ)) {
          group.position.z = previousZ
        } else {
          group.position.x = previousX
          group.position.z = previousZ
        }
      }

      // Pas de bruit de pas en l'air — seulement au sol (debout ou accroupi)
      if (grounded.current) {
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

    // Sous un plafond bas (conduit), impossible de se relever : on reste
    // accroupi même touche relâchée, jusqu'à en être sorti.
    const ceilingY = clampHeadHeight(group.position.x, group.position.z, PLAYER_RADIUS, Infinity)
    const lowCeiling = ceilingY < feetY.current + STANDING_EYE_HEIGHT + HEAD_CLEARANCE
    setForcedCrouch(lowCeiling)

    // Transition douce (pas instantanée) entre hauteur debout et accroupie
    const targetEyeHeight = isCrouching() || lowCeiling ? CROUCH_EYE_HEIGHT : STANDING_EYE_HEIGHT
    eyeHeight.current = THREE.MathUtils.damp(
      eyeHeight.current,
      targetEyeHeight,
      CROUCH_TRANSITION_SPEED,
      delta,
    )

    // Déplacement scripté (échelle) : position imposée, pas de gravité
    const scripted = stepScriptedMove(delta)
    if (scripted) {
      group.position.x = scripted.x
      group.position.z = scripted.z
      feetY.current = scripted.feetY
      grounded.current = true
      verticalVelocity.current = 0
    }

    // Au sol : on suit le sol (marche montée ou descendue), ou on tombe s'il
    // s'est dérobé de plus de STEP_DOWN (bord d'une plateforme, d'un bassin)
    if (grounded.current && !scripted) {
      const support = supportHeight(group.position.x, group.position.z, feetY.current + STEP_UP)
      if (support >= feetY.current - STEP_DOWN) {
        feetY.current = support
      } else {
        grounded.current = false
        verticalVelocity.current = 0
      }
    }

    // Le saut n'est déclenché que si le joueur est au sol
    const jumpPressed = consumeJumpRequest()
    if (jumpPressed && !immobile && grounded.current && !scripted) {
      // Face à un rebord trop haut : on s'y hisse au lieu de sauter
      if (!tryStartLedgeClimb(group.position.x, group.position.z, yaw, feetY.current)) {
        verticalVelocity.current = JUMP_VELOCITY
        grounded.current = false
      }
    }

    // En l'air : gravité, puis atterrissage sur ce qui est sous les pieds
    if (!grounded.current) {
      const previousFeetY = feetY.current
      verticalVelocity.current -= GRAVITY * delta
      feetY.current += verticalVelocity.current * delta
      if (verticalVelocity.current <= 0) {
        const support = supportHeight(group.position.x, group.position.z, previousFeetY + AIR_STEP)
        if (feetY.current <= support) {
          feetY.current = support
          verticalVelocity.current = 0
          grounded.current = true
          playLanding()
        }
      }
    }

    // Toujours résolu, même sans déplacement horizontal (les murs internes
    // n'ont pas besoin qu'on bouge pour nous repousser). Un obstacle en
    // hauteur ne bloque que si la tête le dépasse : linteau franchi debout
    // mais pas en sautant, conduit franchi seulement accroupi.
    const headY = feetY.current + eyeHeight.current + HEAD_CLEARANCE
    const resolved = resolveCollisions(group.position.x, group.position.z, PLAYER_RADIUS, headY)
    group.position.x = resolved.x
    group.position.z = resolved.z

    // Complète la poussée ci-dessus pour le cas où le joueur est déjà pile
    // centré sous l'obstacle (saut sur place) : la tête se cogne au plafond
    // bas (ou à celui de la salle) plutôt que de continuer à monter au travers.
    const proposedHeadY = feetY.current + eyeHeight.current + HEAD_CLEARANCE
    const roomCeilingY = ceilingHeightAt(group.position.x, group.position.z)
    const clampedHeadY = Math.min(
      roomCeilingY,
      clampHeadHeight(group.position.x, group.position.z, PLAYER_RADIUS, proposedHeadY),
    )
    if (clampedHeadY < proposedHeadY && !grounded.current) {
      feetY.current -= proposedHeadY - clampedHeadY
      if (verticalVelocity.current > 0) verticalVelocity.current = 0
    }

    // Hauteur affichée : lissée au sol (marches), exacte en l'air
    displayFeetY.current = grounded.current
      ? THREE.MathUtils.damp(displayFeetY.current, feetY.current, STEP_SMOOTH_SPEED, delta)
      : feetY.current
    group.position.y = displayFeetY.current + eyeHeight.current

    setPlayerGrounded(grounded.current)
    setEyeHeight(eyeHeight.current)
    playerPosition.copy(group.position)

    // Caméra : position voulue (derrière et au-dessus de la tête, ou aux
    // yeux pendant le viseur), puis raccourcie si un obstacle se trouve
    // entre la tête et elle. Fait en dernier, une fois la position du
    // joueur définitive pour cette image.
    const upOffset = THREE.MathUtils.lerp(CAMERA_UP_OFFSET, 0, blend)
    const backOffset = THREE.MathUtils.lerp(CAMERA_BACK_OFFSET, 0, blend)
    // Le groupe n'est tourné que par yaw : (0, up, back) en local donne
    // ceci dans le monde
    cameraTarget.x = group.position.x + backOffset * Math.sin(yaw)
    cameraTarget.y = group.position.y + upOffset
    cameraTarget.z = group.position.z + backOffset * Math.cos(yaw)
    const reach = castCameraRay(group.position, cameraTarget, CAMERA_WALL_MARGIN, displayFeetY.current, roomCeilingY)
    cameraReach.current =
      reach < cameraReach.current
        ? reach
        : THREE.MathUtils.damp(cameraReach.current, reach, CAMERA_RETURN_SPEED, delta)
    camera.position.set(0, upOffset * cameraReach.current, backOffset * cameraReach.current)
    setCameraDistance(Math.hypot(upOffset, backOffset) * cameraReach.current)
  })

  return (
    <group ref={groupRef} position={[START_POINT.x, FLOOR_Y + STANDING_EYE_HEIGHT, START_POINT.z]}>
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
