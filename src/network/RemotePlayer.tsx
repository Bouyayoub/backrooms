import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGLTF, useAnimations } from '@react-three/drei'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { getConnectionStatus } from './connection'
import { getRemoteState, getRemoteStateAge } from './remotePlayerState'
import {
  MODEL_PATH,
  MODEL_SCALE,
  MODEL_ROTATION_Y,
  type AnimationName,
  initAnimation,
  applyAnimation,
} from '../player/characterModelShared'
import { PLAYER_RADIUS } from '../player/PlayerController'
import { setCollider, removeCollider } from '../scene/colliders'
import { HeldCameraMesh } from '../photo/HeldCamera'
import { updateHeldCamera } from '../photo/heldCameraPose'
import { ChestFlashlightMesh, placeChestFlashlight, remoteBeam, useChestFlashlight } from '../flashlight/chestFlashlight'
import { TRAILER_MODE } from '../trailer/trailerMode'

const COLLIDER_ID = 'remote-player'

const POSITION_SMOOTH_SPEED = 12
const ROTATION_SMOOTH_SPEED = 12
// Au-delà de ce délai sans nouvelle donnée reçue, on cache l'avatar plutôt
// que de le laisser figé (déconnexion, coupure réseau...)
const STALE_AFTER_MS = 4000
// Au-delà, un déplacement d'une donnée à l'autre est une téléportation
const TELEPORT_SNAP_DISTANCE = 5

// Amortit un angle en passant par le chemin le plus court (ex: de 179° à
// -179°, ça ne doit pas faire un tour complet) — THREE.MathUtils.damp seul
// ne le sait pas, il amortirait vers la valeur brute.
function dampAngle(current: number, target: number, lambda: number, dt: number) {
  const twoPi = Math.PI * 2
  let delta = ((target - current + Math.PI) % twoPi + twoPi) % twoPi - Math.PI
  return current + delta * (1 - Math.exp(-lambda * dt))
}

export function RemotePlayer() {
  const groupRef = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF(MODEL_PATH)
  // CharacterModel (le joueur local) utilise la scène telle quelle — il n'y
  // en a qu'un. Ici il en faut une deuxième instance indépendante : un
  // .clone() classique ne duplique pas correctement le squelette d'un
  // maillage riggé (les deux partageraient les mêmes os), d'où cet utilitaire
  // dédié de Three.js.
  const model = useMemo(() => cloneSkinned(scene), [scene])
  const { actions } = useAnimations(animations, groupRef)
  const currentAnimation = useRef<AnimationName | null>(null)
  const wasVisible = useRef(false)
  const heldCameraRef = useRef<THREE.Group>(null)
  const chestLamp = useChestFlashlight()

  useEffect(() => {
    initAnimation(actions, currentAnimation)
  }, [actions])

  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    // Mode tournage : le coéquipier est un acteur du trailer (TrailerActor),
    // qui place lui-même sa lampe (remoteBeam)
    if (TRAILER_MODE) return

    const remote = getRemoteState()
    const visible =
      getConnectionStatus() === 'connected' && remote !== null && getRemoteStateAge() < STALE_AFTER_MS

    // Dans un tuyau (salle A3) : invisible, mais toujours suivi
    group.visible = visible && !remote?.hidden
    if (!visible || !remote) {
      wasVisible.current = false
      remoteBeam.placed = false
      // Pas d'obstacle fantôme à l'endroit où l'autre joueur se trouvait
      removeCollider(COLLIDER_ID)
      return
    }

    // Même calcul que CharacterModel pour soi-même : les pieds au sol,
    // l'écart entre les yeux et le sol donné par eyeHeight.
    const targetFeetY = remote.y - remote.eyeHeight

    // Saut de plus de TELEPORT_SNAP_DISTANCE d'un coup : téléporté (trajet en
    // ascenseur, réapparition) ; pas de glissement à travers la carte
    const teleported = Math.hypot(remote.x - group.position.x, remote.z - group.position.z) > TELEPORT_SNAP_DISTANCE
    if (!wasVisible.current || teleported) {
      // Vient de réapparaître (première donnée, reconnexion, téléportation) :
      // on se place directement, pas de glissement depuis une ancienne position.
      group.position.set(remote.x, targetFeetY, remote.z)
      group.rotation.y = remote.yaw
    } else {
      group.position.x = THREE.MathUtils.damp(group.position.x, remote.x, POSITION_SMOOTH_SPEED, delta)
      group.position.y = THREE.MathUtils.damp(group.position.y, targetFeetY, POSITION_SMOOTH_SPEED, delta)
      group.position.z = THREE.MathUtils.damp(group.position.z, remote.z, POSITION_SMOOTH_SPEED, delta)
      group.rotation.y = dampAngle(group.rotation.y, remote.yaw, ROTATION_SMOOTH_SPEED, delta)
    }
    wasVisible.current = true

    applyAnimation(actions, remote.animation, currentAnimation)
    // L'autre joueur voit aussi l'appareil photo dans nos mains
    updateHeldCamera(heldCameraRef.current, model, actions, currentAnimation.current)
    // Sa lampe torche sur la poitrine, vitre allumée avec son faisceau
    placeChestFlashlight(chestLamp.ref.current, model, Boolean(remote.torch), remoteBeam)
    if (chestLamp.material.current) chestLamp.material.current.emissiveIntensity = 3 * (remote.beam?.power ?? 0)

    // Obstacle solide pour le joueur local, mis à jour à sa position réelle
    // chaque frame (pas la position lissée du modèle : moins de décalage
    // entre ce qu'on voit et ce contre quoi on bute).
    // blocksCamera: false : notre caméra peut passer derrière l'autre joueur
    setCollider(COLLIDER_ID, {
      blocksCamera: false,
      minX: remote.x - PLAYER_RADIUS,
      maxX: remote.x + PLAYER_RADIUS,
      minZ: remote.z - PLAYER_RADIUS,
      maxZ: remote.z + PLAYER_RADIUS,
    })
  })

  // Le collider ne doit pas survivre à un démontage (changement de scène...)
  useEffect(() => () => removeCollider(COLLIDER_ID), [])

  return (
    <group ref={groupRef} visible={false}>
      <primitive object={model} scale={MODEL_SCALE} rotation={[0, MODEL_ROTATION_Y, 0]} />
      <HeldCameraMesh ref={heldCameraRef} />
      <ChestFlashlightMesh ref={chestLamp.ref} onMaterial={chestLamp.onMaterial} />
    </group>
  )
}
