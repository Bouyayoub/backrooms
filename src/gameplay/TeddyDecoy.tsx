import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { FLOOR_Y } from '../scene/dimensions'
import { setCollider, removeCollider } from '../scene/colliders'
import { ModelBoundary } from '../scene/ModelBoundary'
import { registerDetectable } from '../photo/objectDetection'
import { onPhotoTaken } from '../photo/photoEvents'
import { getDeathPhase, getPhaseElapsed, isPlayerDead, triggerDeath, type JumpscarePlacement } from '../death/deathState'
import { playTeddyLaugh } from '../audio/soundManager'
import { playerPosition, requestTeleport } from '../player/playerState'
import { setLook } from '../input/lookInput'
import { setFlashlightOverride } from '../flashlight/flashlightState'
import { getDecoySpots, type DecoySpot } from './mazeDecoys'
import { getMaze, useMaze } from './mazeState'

// LE NOUNOURS PIÉGÉ DU LABYRINTHE DU -2 (un leurre : place dans mazeDecoys).
// Un ours en peluche assis au fond d'une impasse. Le prendre en photo tue :
//   0     photo (flash) : tout se bloque, on reste dans le viseur
//   0,3 s il tourne sur lui-même pour regarder le joueur, et son visage
//         change : yeux rouges qui s'allument, sourire plein de dents, tête
//         qui penche
//   1,7 s il se jette sur l'objectif, de plus en plus vite et de plus en
//         plus gros, avec un rire de dément
//   1,95 s impact : l'écran se fend, du sang gicle (CrackOverlay) → noir
// Seul le joueur qui a pris la photo meurt (et voit la scène).

const MODEL_PATH = '/models/props/teddy_bear.glb'
const HEIGHT = 0.55
// Le modèle regarde -X : on le tourne pour qu'il regarde +Z
const MODEL_TURN = Math.PI / 2
// Hauteurs relatives (mesurées sur le modèle) : bas de la tête, yeux,
// sourire ; écart entre les yeux
const NECK = 0.56
const EYES = 0.72
const GRIN = 0.6
const EYE_SPACING = 0.23

const MAX_PHOTO_DISTANCE = 8

// Chronologie (s depuis la photo)
const LOCK_AT = 0.05
const TURN_FROM = 0.3
const TURN_TO = 0.75
const FACE_FROM = 0.45
const FACE_TO = 0.85
const RUSH_AT = 1.7
const IMPACT_AT = 1.95
const BLACKOUT_AT = 3.2
// Arrivée : la tête à RUSH_END devant l'objectif, nounours grossi
const RUSH_END = 0.42
const RUSH_SCALE = 1.5
const HEAD_TILT = 0.38

// --- Modèle : corps et tête séparés (la tête penche), visage d'horreur ----------------

type TeddyParts = {
  body: THREE.BufferGeometry
  head: THREE.BufferGeometry
  material: THREE.Material
  // Pivot de la tête (base du cou), dans le repère du nounours
  neck: THREE.Vector3
  // Dans le repère de la tête (origine = pivot)
  eyes: THREE.Vector3[]
  grin: THREE.Vector3
  grinWidth: number
  headCenterY: number
}

// Garde les triangles retenus par `keep` (géométrie non indexée)
function subset(geometry: THREE.BufferGeometry, keep: (triangle: number) => boolean) {
  const result = new THREE.BufferGeometry()
  const count = geometry.getAttribute('position').count / 3
  const kept: number[] = []
  for (let t = 0; t < count; t++) if (keep(t)) kept.push(t)
  for (const name of Object.keys(geometry.attributes)) {
    const source = geometry.getAttribute(name) as THREE.BufferAttribute
    const size = source.itemSize
    const array = new Float32Array(kept.length * 3 * size)
    kept.forEach((t, k) => {
      for (let v = 0; v < 3; v++) for (let i = 0; i < size; i++) array[(k * 3 + v) * size + i] = source.getComponent(t * 3 + v, i)
    })
    result.setAttribute(name, new THREE.BufferAttribute(array, size))
  }
  return result
}

function prepareTeddy(scene: THREE.Object3D): TeddyParts {
  const root = scene.clone(true)
  root.updateMatrixWorld(true)
  let mesh: THREE.Mesh | null = null
  root.traverse((object) => {
    if (!mesh && (object as THREE.Mesh).isMesh) mesh = object as THREE.Mesh
  })
  if (!mesh) throw new Error('teddy_bear.glb : aucun maillage')
  const source = mesh as THREE.Mesh
  let geometry = source.geometry.clone().applyMatrix4(source.matrixWorld)
  if (geometry.index) geometry = geometry.toNonIndexed()
  geometry.rotateY(MODEL_TURN)
  geometry.computeBoundingBox()
  const size = geometry.boundingBox!.getSize(new THREE.Vector3())
  geometry.scale(HEIGHT / size.y, HEIGHT / size.y, HEIGHT / size.y)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)

  // Tête : les triangles au-dessus du cou
  const position = geometry.getAttribute('position')
  const centroidY = (t: number) => (position.getY(t * 3) + position.getY(t * 3 + 1) + position.getY(t * 3 + 2)) / 3
  const neckY = NECK * HEIGHT
  const head = subset(geometry, (t) => centroidY(t) > neckY)
  const body = subset(geometry, (t) => centroidY(t) <= neckY)
  head.computeBoundingBox()
  const headBox = head.boundingBox!
  const neck = new THREE.Vector3((headBox.min.x + headBox.max.x) / 2, neckY, (headBox.min.z + headBox.max.z) / 2)
  head.translate(-neck.x, -neck.y, -neck.z)
  head.computeBoundingBox()

  // Points du visage : rayons tirés de face (+Z) sur la tête
  const probe = new THREE.Mesh(head, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  const raycaster = new THREE.Raycaster()
  const surface = (x: number, y: number) => {
    raycaster.set(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1))
    const hit = raycaster.intersectObject(probe, false)[0]
    return new THREE.Vector3(x, y, hit ? hit.point.z : head.boundingBox!.max.z)
  }
  const eyeY = EYES * HEIGHT - neckY
  const half = (EYE_SPACING * HEIGHT) / 2
  const eyes = [surface(-half, eyeY), surface(half, eyeY)]
  const grin = surface(0, GRIN * HEIGHT - neckY)
  ;(probe.material as THREE.Material).dispose()

  return {
    body,
    head,
    material: source.material as THREE.Material,
    neck,
    eyes,
    grin,
    grinWidth: EYE_SPACING * HEIGHT * 2.2,
    headCenterY: (headBox.min.y + headBox.max.y) / 2,
  }
}

// Sourire d'horreur : bouche noire en croissant, bordée de rouge, pleine de
// dents pointues (dessiné une fois)
function makeGrinTexture() {
  const w = 256
  const h = 128
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  // Croissant : arc du haut presque plat, arc du bas profond
  const mouth = new Path2D()
  mouth.moveTo(8, 34)
  mouth.quadraticCurveTo(w / 2, 58, w - 8, 34)
  mouth.quadraticCurveTo(w / 2, 150, 8, 34)
  c.fillStyle = '#5a0006'
  c.fill(mouth)
  c.save()
  c.clip(mouth)
  c.fillStyle = '#0a0000'
  c.fillRect(0, 0, w, h)
  // Dents du haut et du bas
  c.fillStyle = '#efe6d2'
  const teeth = 13
  for (let i = 0; i < teeth; i++) {
    const x0 = 8 + ((w - 16) * i) / teeth
    const x1 = 8 + ((w - 16) * (i + 1)) / teeth
    const mid = (x0 + x1) / 2
    const u = mid / w - 0.5
    const topY = 34 + 24 * (1 - (2 * u) ** 2)
    c.beginPath()
    c.moveTo(x0, topY - 6)
    c.lineTo(x1, topY - 6)
    c.lineTo(mid, topY + 18 + Math.random() * 10)
    c.fill()
    const bottomY = 34 + 92 * (1 - (2 * u) ** 2) * 0.62
    c.beginPath()
    c.moveTo(x0, bottomY + 8)
    c.lineTo(x1, bottomY + 8)
    c.lineTo(mid, bottomY - 14 - Math.random() * 8)
    c.fill()
  }
  c.restore()
  c.strokeStyle = '#8a0a0e'
  c.lineWidth = 3
  c.stroke(mouth)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// Yeux : non éclairés (ils luisent dans le noir), rouge vif au cœur blanc
const eyeGlowMaterial = new THREE.MeshBasicMaterial({ color: '#ff1a0a', toneMapped: false })
const eyeCoreMaterial = new THREE.MeshBasicMaterial({ color: '#fff4e8', toneMapped: false })
const eyeGeometry = new THREE.SphereGeometry(1, 12, 8)
// Halo autour de chaque œil (toujours tourné vers la caméra)
function makeHaloTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255, 60, 30, 0.9)')
  g.addColorStop(0.35, 'rgba(255, 20, 10, 0.35)')
  g.addColorStop(1, 'rgba(255, 0, 0, 0)')
  c.fillStyle = g
  c.fillRect(0, 0, size, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
const haloMaterial = new THREE.SpriteMaterial({
  map: makeHaloTexture(),
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
})

// --- Piège ------------------------------------------------------------------------------

const trap = {
  active: false,
  restYaw: 0,
  faceYaw: 0,
  rest: new THREE.Vector3(),
  // Bout de la ruée (position du nounours), figé au début de la ruée
  rushTarget: null as THREE.Vector3 | null,
  // Position et tête du nounours, lues par le regard forcé
  position: new THREE.Vector3(),
  headY: 0,
  // La lampe est maintenue allumée pendant la scène
  lampHeld: false,
}

function resetTrap() {
  trap.active = false
  trap.rushTarget = null
  if (trap.lampHeld) setFlashlightOverride(null)
  trap.lampHeld = false
}

// Outil de développement : scène figée à l'instant t (s depuis la photo),
// sans mourir (null : retour à la normale). Voir __teddyPose plus bas.
let debugPoseT: number | null = null

// Mise en place de la scène : d'où il part, vers où il se tourne
function poseTrap(spot: DecoySpot) {
  trap.rushTarget = null
  trap.restYaw = spot.yaw
  trap.rest.set(spot.x, FLOOR_Y, spot.z)
  trap.position.copy(trap.rest)
  // Il se tourne vers le joueur (par le plus court chemin)
  let face = Math.atan2(playerPosition.x - spot.x, playerPosition.z - spot.z)
  while (face - spot.yaw > Math.PI) face -= Math.PI * 2
  while (face - spot.yaw < -Math.PI) face += Math.PI * 2
  trap.faceYaw = face
}

const smooth = (from: number, to: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)))
  return k * k * (3 - 2 * k)
}

function springTrap(spot: DecoySpot) {
  if (trap.active || isPlayerDead()) return
  trap.active = true
  poseTrap(spot)
  // La mort éteint la lampe (voir FlashlightRig) : ici on doit le voir
  // se retourner et foncer, elle reste allumée
  setFlashlightOverride(1)
  trap.lampHeld = true
  triggerDeath({
    lockAt: LOCK_AT,
    place: (): JumpscarePlacement => ({
      get monsterX() {
        return trap.position.x
      },
      get monsterZ() {
        return trap.position.z
      },
      get lookY() {
        return trap.headY
      },
      revealAt: RUSH_AT,
      attackAfter: IMPACT_AT - RUSH_AT,
      blackoutAfter: BLACKOUT_AT - IMPACT_AT,
      hideMonster: true,
      breathing: false,
      scream: playTeddyLaugh,
      effect: 'crack',
      crackAt: IMPACT_AT,
      keepViewfinder: true,
      onEnd: resetTrap,
    }),
  })
}

const cameraPosition = new THREE.Vector3()
const cameraForward = new THREE.Vector3()
const faceWorld = new THREE.Vector3()

function Teddy({ spot }: { spot: DecoySpot }) {
  const { scene } = useGLTF(MODEL_PATH)
  const parts = useMemo(() => prepareTeddy(scene), [scene])
  useEffect(
    () => () => {
      parts.body.dispose()
      parts.head.dispose()
    },
    [parts],
  )
  const grinTexture = useMemo(makeGrinTexture, [])
  const grinMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ map: grinTexture, transparent: true, alphaTest: 0.05, toneMapped: false }),
    [grinTexture],
  )
  useEffect(
    () => () => {
      grinTexture.dispose()
      grinMaterial.dispose()
    },
    [grinTexture, grinMaterial],
  )
  const camera = useThree((state) => state.camera)

  const groupRef = useRef<THREE.Group>(null)
  const headRef = useRef<THREE.Group>(null)
  const faceRef = useRef<THREE.Group>(null)

  // Obstacle et détection photo
  useEffect(() => {
    const id = 'maze-teddy'
    setCollider(id, { minX: spot.x - 0.22, maxX: spot.x + 0.22, minZ: spot.z - 0.22, maxZ: spot.z + 0.22, topY: FLOOR_Y + HEIGHT })
    const unregister = registerDetectable({
      instanceId: 'maze-teddy-decoy',
      objectiveId: 'decoy-teddy',
      center: new THREE.Vector3(spot.x, FLOOR_Y + HEIGHT * 0.5, spot.z),
      radius: HEIGHT * 0.55,
      maxDistance: MAX_PHOTO_DISTANCE,
    })
    const unsubscribe = onPhotoTaken((detected) => {
      if (detected.some((item) => item.instanceId === 'maze-teddy-decoy')) springTrap(spot)
    })
    return () => {
      removeCollider(id)
      unregister()
      unsubscribe()
    }
  }, [spot])

  useFrame(() => {
    const group = groupRef.current
    const head = headRef.current
    const face = faceRef.current
    if (!group || !head || !face) return
    const running = (trap.active && getDeathPhase() === 'jumpscare') || debugPoseT !== null
    if (!running) {
      if (trap.active && getDeathPhase() === 'alive') resetTrap()
      group.position.set(spot.x, FLOOR_Y, spot.z)
      group.rotation.set(0, spot.yaw, 0)
      group.scale.setScalar(1)
      head.rotation.set(0, 0, 0)
      face.visible = false
      trap.position.copy(group.position)
      trap.headY = FLOOR_Y + parts.neck.y + parts.headCenterY
      return
    }
    const t = debugPoseT ?? getPhaseElapsed()
    if (t < RUSH_AT) trap.rushTarget = null
    // Demi-tour vers le joueur
    group.rotation.y = THREE.MathUtils.lerp(trap.restYaw, trap.faceYaw, smooth(TURN_FROM, TURN_TO, t))
    // Visage
    const k = smooth(FACE_FROM, FACE_TO, t)
    face.visible = k > 0
    face.scale.setScalar(Math.max(0.001, k))
    head.rotation.z = HEAD_TILT * k
    head.rotation.x = -0.12 * k

    // Ruée sur l'objectif : de plus en plus vite
    let scale = 1
    if (t >= RUSH_AT) {
      if (!trap.rushTarget) {
        // Le milieu du visage (entre les yeux) finit droit devant l'objectif
        group.position.copy(trap.rest)
        group.scale.setScalar(1)
        group.updateMatrixWorld(true)
        faceWorld.copy(parts.eyes[0]).add(parts.eyes[1]).multiplyScalar(0.5)
        head.localToWorld(faceWorld)
        const offset = faceWorld.sub(trap.rest).multiplyScalar(RUSH_SCALE)
        camera.getWorldPosition(cameraPosition)
        camera.getWorldDirection(cameraForward)
        trap.rushTarget = cameraPosition.clone().addScaledVector(cameraForward, RUSH_END).sub(offset)
      }
      const r = Math.min(1, (t - RUSH_AT) / (IMPACT_AT - RUSH_AT))
      const ease = r * r * r
      group.position.lerpVectors(trap.rest, trap.rushTarget, ease)
      scale = 1 + (RUSH_SCALE - 1) * ease
    } else {
      group.position.copy(trap.rest)
    }
    group.scale.setScalar(scale)
    trap.position.copy(group.position)
    trap.headY = group.position.y + (parts.neck.y + parts.headCenterY) * scale
  })

  const eyeRadius = HEIGHT * 0.042
  return (
    <group ref={groupRef}>
      <mesh geometry={parts.body} material={parts.material} />
      <group ref={headRef} position={parts.neck}>
        <mesh geometry={parts.head} material={parts.material} />
        <group ref={faceRef} visible={false}>
          {parts.eyes.map((eye, i) => (
            <group key={i} position={[eye.x, eye.y, eye.z + eyeRadius * 0.4]}>
              <mesh geometry={eyeGeometry} material={eyeGlowMaterial} scale={eyeRadius} />
              <mesh geometry={eyeGeometry} material={eyeCoreMaterial} scale={eyeRadius * 0.45} position={[0, 0, eyeRadius * 0.7]} />
              <sprite material={haloMaterial} scale={eyeRadius * 7} />
            </group>
          ))}
          {/* Incliné vers le haut : on regarde le nounours de haut, assis par terre */}
          <mesh position={[parts.grin.x, parts.grin.y - HEIGHT * 0.01, parts.grin.z + 0.015]} rotation={[-0.45, 0, 0]} material={grinMaterial}>
            <planeGeometry args={[parts.grinWidth, parts.grinWidth * 0.6]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

export function TeddyDecoy() {
  const maze = useMaze()
  const spots = getDecoySpots(maze)
  return (
    <ModelBoundary name={MODEL_PATH}>
      {spots.map((spot) => (
        <Teddy key={`${maze.seed}-${spot.id}`} spot={spot} />
      ))}
    </ModelBoundary>
  )
}

// Outils de développement : se placer face au nounours (à 2,5 m), et figer
// sa scène à un instant donné (s depuis la photo ; null pour arrêter)
if (import.meta.env.DEV) {
  Object.assign(window, {
    __teddyPose: (t: number | null) => {
      const spot = getDecoySpots(getMaze())[0]
      if (spot && t !== null && debugPoseT === null) poseTrap(spot)
      debugPoseT = t
    },
    __goToTeddy: (distance = 2.5) => {
      const spot = getDecoySpots(getMaze())[0]
      if (!spot) return
      const x = spot.x + Math.sin(spot.yaw) * distance
      const z = spot.z + Math.cos(spot.yaw) * distance
      requestTeleport(x, z)
      // Regard vers lui (l'avant du joueur est (-sin(yaw), -cos(yaw))), un
      // peu baissé : il est assis par terre
      setLook(spot.yaw, -Math.atan2(1.6 - HEIGHT * 0.5, distance))
    },
  })
}
