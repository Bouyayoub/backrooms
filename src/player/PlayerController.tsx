import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import * as THREE from 'three'
import { getMovementVector } from '../input/movementInput'
import { getLookState } from '../input/lookInput'
import { consumeJumpRequest, isCrouching } from '../input/actionInput'
import { playFootstep, playLanding, playWaterStep } from '../audio/soundManager'
import { emitNoise } from '../gameplay/noiseState'
import { resolveCollisions, clampHeadHeight, castCameraRay } from '../scene/colliders'
import {
  playerPosition,
  setPlayerGrounded,
  setEyeHeight,
  setCameraBlend,
  setFirstPersonView,
  setForcedCrouch,
  isForcedCrouch,
  setCameraDistance,
  consumeTeleport,
  isScriptedMoveActive,
  stepScriptedMove,
  requestScriptedMove,
  getScriptedMoveOptions,
  getControlOverride,
  setControlOverride,
  cancelScriptedMove,
  setLocomotion,
  setWading,
  type Locomotion,
  type FrontCamera,
} from './playerState'
import {
  SWIM_WATERLINE,
  SWIM_EYE_HEIGHT,
  SWIM_SPEED,
  CRAWL_EYE_HEIGHT,
  CRAWL_SPEED,
  CRAWL_BACK_SPEED,
  LAND_HEIGHT,
  HARD_LAND_HEIGHT,
  LAND_TIME_SCALE,
  HARD_LAND_TIME_SCALE,
  WADE_MIN_DEPTH,
  WADE_SPEED_FACTOR,
  WADE_CROUCH_SPEED_FACTOR,
  WADE_STEP_DISTANCE,
} from './locomotionConfig'
import { waterSurfaceAt, waterCurrentAt } from '../scene/water'
import { buildLedgeClimb } from './climbLedgeMotion'
import { isGalleryOpen, isViewfinderOpen, isViewfinderReady } from '../photo/photoState'
import { isDarkZoneAt } from '../flashlight/darkZones'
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
// Plafond bas cherché un peu au-delà du joueur : accroupi, il se met à plat
// ventre en arrivant devant l'entrée d'un tunnel (sinon sa tête, encore à
// hauteur accroupie, buterait dessus)
const CRAWL_LOOKAHEAD = 0.45
// Durées des clips d'atterrissage (voir tools/retarget-mixamo.mjs)
const LAND_CLIP_DURATION = 1.23
const HARD_LAND_CLIP_DURATION = 1.93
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
// Zones noires du niveau -2 (voir darkZones) : la caméra passe aux yeux du
// personnage (première personne, sans zoom), pour que son corps ne cache
// pas le faisceau de la lampe torche ; elle revient derrière lui en
// ressortant. Transition un peu plus lente que celle du viseur.
const FIRST_PERSON_BLEND_SPEED = 6
// Caméra contre les murs : distance gardée entre la caméra et un obstacle,
// et vitesse à laquelle elle se recule une fois la voie libre (elle
// avance, elle, instantanément : on ne doit jamais voir à travers un mur).
const CAMERA_WALL_MARGIN = 0.2
const CAMERA_RETURN_SPEED = 8
// Caméra de face (glissade dans un tuyau) : passage rapide vers elle, retour
// plus lent derrière le joueur une fois arrivé
const FRONT_CAMERA_IN_SPEED = 6
const FRONT_CAMERA_OUT_SPEED = 2.2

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
  if (ceilingHeightAt(endX, endZ, top) < top + CROUCH_EYE_HEIGHT + HEAD_CLEARANCE) return false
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

// Nage : distance entre deux brasses bruyantes (voir noiseState)
const SWIM_STROKE_DISTANCE = 1.1

// Un pas : son et bruit, selon qu'on marche au sec ou dans l'eau (debout
// ou accroupi : discret)
function footstep(x: number, z: number, wading: boolean, quiet: boolean) {
  if (!wading) {
    playFootstep()
    emitNoise(x, z, 'step')
  } else if (quiet) {
    playWaterStep(0.12)
    emitNoise(x, z, 'wade-quiet')
  } else {
    playWaterStep(0.55)
    emitNoise(x, z, 'wade')
  }
}

// Objets/refs réutilisés chaque frame pour éviter d'en recréer à chaque appel
const movement = { x: 0, z: 0 }
const overrideInput = { x: 0, z: 0 }
const cameraTarget = { x: 0, y: 0, z: 0 }
const waterCurrent = { x: 0, z: 0 }
const frontTarget = new THREE.Vector3()
const frontPosition = new THREE.Vector3()
// Changement de plan (le tronçon passe à une autre caméra de face) : fondu
// depuis la position réelle de la caméra à cet instant
const frontFrom = new THREE.Vector3()
const lastCameraWorld = new THREE.Vector3()
const FRONT_CAMERA_CUT_TIME = 0.45
const frontLookMatrix = new THREE.Matrix4()
const frontQuaternion = new THREE.Quaternion()
const groupQuaternion = new THREE.Quaternion()
const normalPosition = new THREE.Vector3()
const normalQuaternion = new THREE.Quaternion()
const normalEuler = new THREE.Euler()
const WORLD_UP = new THREE.Vector3(0, 1, 0)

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
  const firstPersonBlend = useRef(0)
  // Part (0 à 1) de la distance normale de la caméra effectivement utilisée
  const cameraReach = useRef(1)
  // Part de la caméra de face (0 = caméra normale), et ses derniers réglages
  // (gardés pour le retour en douceur une fois le tronçon fini)
  const frontBlend = useRef(0)
  const lastFrontCamera = useRef<FrontCamera | null>(null)
  // Avancement du fondu entre deux plans (1 = fini)
  const frontCut = useRef(1)
  // À pied, à la nage ou en rampant (voir locomotionConfig)
  const mode = useRef<Locomotion>('walk')
  // Point le plus haut atteint depuis que les pieds ont quitté le sol :
  // hauteur de la chute à l'atterrissage
  const airPeak = useRef(FLOOR_Y)

  useFrame((_, delta) => {
    const group = groupRef.current
    const camera = cameraRef.current
    if (!group || !camera) return

    // Réapparition : on repart debout, au sol, à la position demandée
    const teleport = consumeTeleport()
    if (teleport) {
      // Ce qui était en cours (échelle, bouton tenu, banc...) s'arrête
      cancelScriptedMove()
      setControlOverride(null)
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
      mode.current = 'walk'
    }

    const { yaw, pitch } = getLookState()
    group.rotation.y = yaw
    camera.rotation.x = pitch

    // Viseur ouvert : le joueur devient immobile ; une fois l'appareil sorti
    // (viseur prêt), la caméra glisse de derrière le personnage jusqu'à ses
    // yeux (origine du groupe) en zoomant.
    // Jumpscare : passage instantané aux yeux, face au monstre.
    const viewfinder = isViewfinderOpen()
    const jumpscare = getDeathPhase() === 'jumpscare' && isPlayerLocked()
    cameraBlend.current = jumpscare
      ? 1
      : THREE.MathUtils.damp(cameraBlend.current, isViewfinderReady() ? 1 : 0, CAMERA_BLEND_SPEED, delta)
    const blend = cameraBlend.current
    const fov = THREE.MathUtils.lerp(THIRD_PERSON_FOV, VIEWFINDER_FOV, blend)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    setCameraBlend(blend)
    // Première personne dans le noir (pas pendant une mort : la mise en
    // scène gère sa caméra)
    const firstPerson = isDarkZoneAt(group.position.x, group.position.z) && !isPlayerLocked()
    setFirstPersonView(firstPerson)
    firstPersonBlend.current = THREE.MathUtils.damp(firstPersonBlend.current, firstPerson ? 1 : 0, FIRST_PERSON_BLEND_SPEED, delta)
    if (firstPersonBlend.current > 0.998) firstPersonBlend.current = 1
    if (firstPersonBlend.current < 0.002) firstPersonBlend.current = 0
    // Rapprochement de la caméra : le plus avancé des deux (viseur, noir)
    const eyeBlend = Math.max(blend, firstPersonBlend.current)

    // La galerie, le tableau et le téléphone couvrent l'écran : le joueur
    // doit rester en place derrière
    // Pendant un déplacement scripté (échelle) aussi
    const uiLocked =
      viewfinder || isGalleryOpen() || isBoardOpen() || isPhoneMenuOpen() || isKeypadOpen() || isPlayerLocked()
    // Un objet qui a pris la main (caisse poussée, banc) gère lui-même les
    // déplacements (plus bas)
    const override = getControlOverride()
    const immobile = uiLocked || isScriptedMoveActive() || override !== null
    if (immobile) {
      movement.x = 0
      movement.z = 0
    } else {
      getMovementVector(movement)
    }
    // Les pieds dans une eau peu profonde (position de l'image précédente)
    const shallowSurface = waterSurfaceAt(group.position.x, group.position.z)
    const wading =
      mode.current === 'walk' &&
      grounded.current &&
      shallowSurface !== null &&
      shallowSurface - feetY.current > WADE_MIN_DEPTH
    const quietWading = wading && (isCrouching() || isForcedCrouch())
    setWading(wading)
    // Vitesse selon le mode (celui de l'image précédente)
    const speed =
      mode.current === 'swim'
        ? SWIM_SPEED
        : mode.current === 'crawl'
          ? movement.z > 0.3
            ? CRAWL_BACK_SPEED
            : CRAWL_SPEED
          : wading
            ? MOVE_SPEED * (quietWading ? WADE_CROUCH_SPEED_FACTOR : WADE_SPEED_FACTOR)
            : MOVE_SPEED
    // À la nage, un courant peut entraîner le joueur (bouche de filtration
    // de la salle A2), même s'il ne bouge pas lui-même
    const drifting =
      mode.current === 'swim' && !isScriptedMoveActive() && waterCurrentAt(group.position.x, group.position.z, waterCurrent)
    if (movement.x !== 0 || movement.z !== 0 || drifting) {
      // Le vecteur d'entrée est local (avant/côté par rapport au regard) :
      // on le fait pivoter par yaw pour obtenir un déplacement monde.
      const worldX = movement.x * Math.cos(yaw) + movement.z * Math.sin(yaw)
      const worldZ = -movement.x * Math.sin(yaw) + movement.z * Math.cos(yaw)

      const previousX = group.position.x
      const previousZ = group.position.z
      group.position.x += worldX * speed * delta
      group.position.z += worldZ * speed * delta
      if (drifting) {
        group.position.x += waterCurrent.x * delta
        group.position.z += waterCurrent.z * delta
      }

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
      const stepTop = feetY.current + (grounded.current || mode.current === 'swim' ? STEP_UP : AIR_STEP)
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
          footstep(group.position.x, group.position.z, wading, quietWading)
          stepDistance.current = 0
        }
        wasMoving.current = true

        const stepLength = wading ? WADE_STEP_DISTANCE : STEP_DISTANCE
        stepDistance.current += Math.hypot(movement.x, movement.z) * speed * delta
        while (stepDistance.current >= stepLength) {
          stepDistance.current -= stepLength
          footstep(group.position.x, group.position.z, wading, quietWading)
        }
      } else if (mode.current === 'swim') {
        // Nage : une brasse bruyante tous les SWIM_STROKE_DISTANCE
        wasMoving.current = false
        stepDistance.current += Math.hypot(movement.x, movement.z) * speed * delta
        if (stepDistance.current >= SWIM_STROKE_DISTANCE) {
          stepDistance.current = 0
          playWaterStep(0.45)
          emitNoise(group.position.x, group.position.z, 'swim')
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

    // Contrôle délégué (caisse, banc) : l'objet décide du déplacement
    if (override) {
      if (uiLocked) {
        overrideInput.x = 0
        overrideInput.z = 0
      } else {
        getMovementVector(overrideInput)
      }
      const { dx, dz } = override.update(delta, overrideInput, yaw)
      group.position.x += dx
      group.position.z += dz
    }

    // Sous un plafond bas (conduit), impossible de se relever : on reste
    // accroupi même touche relâchée, jusqu'à en être sorti.
    const ceilingY = clampHeadHeight(group.position.x, group.position.z, PLAYER_RADIUS, Infinity)
    const lowCeiling = ceilingY < feetY.current + STANDING_EYE_HEIGHT + HEAD_CLEARANCE
    // Plus bas encore (tunnel) : à plat ventre, sans pouvoir se relever. On
    // s'y met de soi-même, accroupi devant l'entrée.
    const crouchHead = feetY.current + CROUCH_EYE_HEIGHT + HEAD_CLEARANCE
    const ceilingNear = clampHeadHeight(group.position.x, group.position.z, PLAYER_RADIUS + CRAWL_LOOKAHEAD, Infinity)
    const wantsLow = isCrouching() || lowCeiling
    const crawling =
      mode.current !== 'swim' &&
      !override &&
      !isScriptedMoveActive() &&
      (ceilingY < crouchHead || (wantsLow && ceilingNear < crouchHead))
    if (mode.current !== 'swim') mode.current = crawling ? 'crawl' : 'walk'
    setForcedCrouch(lowCeiling && !crawling)

    // Transition douce (pas instantanée) entre les hauteurs des yeux :
    // imposée (assis...), à la nage, à plat ventre, accroupi ou debout
    const imposedEyeHeight = getScriptedMoveOptions()?.eyeHeight ?? override?.eyeHeight
    const targetEyeHeight =
      imposedEyeHeight ??
      (mode.current === 'swim'
        ? SWIM_EYE_HEIGHT
        : crawling
          ? CRAWL_EYE_HEIGHT
          : wantsLow
            ? CROUCH_EYE_HEIGHT
            : STANDING_EYE_HEIGHT)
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

    // NAGE : dans une eau plus profonde que la hauteur de flottaison, les
    // pieds ne touchent pas le fond : le joueur remonte (ou s'enfonce un
    // peu après un plongeon) jusqu'à flotter, sans gravité ni saut.
    const surface = scripted ? null : waterSurfaceAt(group.position.x, group.position.z)
    let swimming = false
    if (surface !== null) {
      const floatFeet = surface - SWIM_WATERLINE
      const bottom = supportHeight(group.position.x, group.position.z, feetY.current + STEP_UP)
      // Déjà en train de nager et encore dans l'eau : on suit la surface même
      // si elle baisse plus vite qu'on ne flotte (cuve qui se vide, salle A2)
      const stillInWater = mode.current === 'swim' && feetY.current < surface - 0.5
      swimming = bottom < floatFeet - 0.05 && (feetY.current <= floatFeet + 0.05 || stillInWater)
      if (swimming) {
        verticalVelocity.current = THREE.MathUtils.damp(verticalVelocity.current, 0, 6, delta)
        feetY.current += verticalVelocity.current * delta
        feetY.current = Math.max(bottom, THREE.MathUtils.damp(feetY.current, floatFeet, 2.5, delta))
        grounded.current = false
      }
    }
    // Plongeon : on tombe dans une eau profonde depuis plus haut que sa
    // surface, pieds au-dessus de l'eau (saut du balcon de A2...) : grosse
    // éclaboussure bruyante, comme un atterrissage dans l'eau
    if (swimming && mode.current !== 'swim' && surface !== null && airPeak.current > surface) {
      playWaterStep(0.9)
      emitNoise(group.position.x, group.position.z, 'splash-land')
    }
    // Sortie de l'eau (fond qui remonte, escalier) : on retombe sur le fond
    if (!swimming && mode.current === 'swim') {
      mode.current = 'walk'
      verticalVelocity.current = 0
    }
    if (swimming) mode.current = 'swim'
    // Hauteur de chute : depuis le point le plus haut atteint en l'air
    if (grounded.current || swimming || scripted) airPeak.current = feetY.current
    else airPeak.current = Math.max(airPeak.current, feetY.current)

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
    // À la nage : pas de saut, mais on peut se hisser hors de l'eau sur le
    // bord du bassin. À plat ventre : rien.
    const jumpPressed = consumeJumpRequest()
    if (jumpPressed && !immobile && (grounded.current || swimming) && !scripted && mode.current !== 'crawl') {
      // Face à un rebord trop haut : on s'y hisse au lieu de sauter
      if (!tryStartLedgeClimb(group.position.x, group.position.z, yaw, feetY.current) && !swimming) {
        verticalVelocity.current = JUMP_VELOCITY
        grounded.current = false
      }
    }

    // En l'air : gravité, puis atterrissage sur ce qui est sous les pieds
    if (!grounded.current && !swimming) {
      const previousFeetY = feetY.current
      verticalVelocity.current -= GRAVITY * delta
      feetY.current += verticalVelocity.current * delta
      if (verticalVelocity.current <= 0) {
        const support = supportHeight(group.position.x, group.position.z, previousFeetY + AIR_STEP)
        if (feetY.current <= support) {
          feetY.current = support
          verticalVelocity.current = 0
          grounded.current = true
          // Dans l'eau : une grosse éclaboussure, très bruyante
          const landingWater = waterSurfaceAt(group.position.x, group.position.z)
          if (landingWater !== null && landingWater - feetY.current > WADE_MIN_DEPTH) {
            playWaterStep(0.9)
            emitNoise(group.position.x, group.position.z, 'splash-land')
          } else {
            playLanding()
            emitNoise(group.position.x, group.position.z, 'land')
          }
          // Chute haute : réception (immobile le temps du clip)
          const fall = airPeak.current - feetY.current
          if (fall >= LAND_HEIGHT) {
            const hard = fall >= HARD_LAND_HEIGHT
            const timeScale = hard ? HARD_LAND_TIME_SCALE : LAND_TIME_SCALE
            const duration = (hard ? HARD_LAND_CLIP_DURATION : LAND_CLIP_DURATION) / timeScale
            const here = { x: group.position.x, z: group.position.z, feetY: feetY.current }
            requestScriptedMove([here, here], duration, {
              animation: hard ? 'hardland' : 'land',
              facingYaw: yaw,
              animationTimeScale: timeScale,
            })
          }
          airPeak.current = feetY.current
        }
      }
    }

    // Toujours résolu, même sans déplacement horizontal (les murs internes
    // n'ont pas besoin qu'on bouge pour nous repousser). Un obstacle en
    // hauteur ne bloque que si la tête le dépasse : linteau franchi debout
    // mais pas en sautant, conduit franchi seulement accroupi.
    // Sauf pendant un trajet imposé qui traverse les obstacles (glissade
    // dans un tuyau : sinon on serait repoussé hors du tuyau)
    const headY = feetY.current + eyeHeight.current + HEAD_CLEARANCE
    if (!getScriptedMoveOptions()?.passThrough) {
      const resolved = resolveCollisions(group.position.x, group.position.z, PLAYER_RADIUS, headY)
      group.position.x = resolved.x
      group.position.z = resolved.z
    }

    // Complète la poussée ci-dessus pour le cas où le joueur est déjà pile
    // centré sous l'obstacle (saut sur place) : la tête se cogne au plafond
    // bas (ou à celui de la salle) plutôt que de continuer à monter au travers.
    const proposedHeadY = feetY.current + eyeHeight.current + HEAD_CLEARANCE
    const roomCeilingY = ceilingHeightAt(group.position.x, group.position.z, feetY.current)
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
    setLocomotion(mode.current)
    setEyeHeight(eyeHeight.current)
    playerPosition.copy(group.position)

    // Caméra : position voulue (derrière et au-dessus de la tête, ou aux
    // yeux pendant le viseur), puis raccourcie si un obstacle se trouve
    // entre la tête et elle. Fait en dernier, une fois la position du
    // joueur définitive pour cette image.
    const upOffset = THREE.MathUtils.lerp(CAMERA_UP_OFFSET, 0, eyeBlend)
    const backOffset = THREE.MathUtils.lerp(CAMERA_BACK_OFFSET, 0, eyeBlend)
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

    // Caméra de face (glissade dans un tuyau, salle A3) : devant le
    // personnage, tournée vers lui ; mélangée à la caméra normale
    const front = getScriptedMoveOptions()?.frontCamera
    if (front && front !== lastFrontCamera.current) {
      // Nouveau plan : fondu depuis là où est la caméra, sauf au tout début
      // (la caméra normale fait alors le lien, par frontBlend)
      frontCut.current = frontBlend.current > 0 ? 0 : 1
      frontFrom.copy(lastCameraWorld)
      lastFrontCamera.current = front
    }
    frontBlend.current = THREE.MathUtils.damp(
      frontBlend.current,
      front ? 1 : 0,
      front ? FRONT_CAMERA_IN_SPEED : FRONT_CAMERA_OUT_SPEED,
      delta,
    )
    if (frontBlend.current < 0.002) frontBlend.current = 0
    const shot = lastFrontCamera.current
    if (frontBlend.current > 0 && shot) {
      frontTarget.set(group.position.x, displayFeetY.current + shot.height, group.position.z)
      shot.place(group.position.x, displayFeetY.current, group.position.z, frontPosition)
      if (frontCut.current < 1) {
        frontCut.current = Math.min(1, frontCut.current + delta / FRONT_CAMERA_CUT_TIME)
        frontPosition.lerpVectors(frontFrom, frontPosition, THREE.MathUtils.smoothstep(frontCut.current, 0, 1))
      }
      // Orientation monde de la caméra (regard vers le personnage), puis
      // ramenée dans le repère du groupe (tourné par le regard)
      frontLookMatrix.lookAt(frontPosition, frontTarget, WORLD_UP)
      frontQuaternion.setFromRotationMatrix(frontLookMatrix)
      group.updateMatrixWorld()
      group.getWorldQuaternion(groupQuaternion)
      frontQuaternion.premultiply(groupQuaternion.invert())
      group.worldToLocal(frontPosition)

      normalPosition.copy(camera.position)
      normalQuaternion.setFromEuler(normalEuler.set(pitch, 0, 0))
      const b = frontBlend.current
      camera.position.lerpVectors(normalPosition, frontPosition, b)
      camera.quaternion.slerpQuaternions(normalQuaternion, frontQuaternion, b)
      setCameraDistance(THREE.MathUtils.lerp(Math.hypot(upOffset, backOffset) * cameraReach.current, 1.5, b))
    } else {
      camera.rotation.set(pitch, 0, 0)
    }
    camera.getWorldPosition(lastCameraWorld)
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
