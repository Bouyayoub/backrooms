import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { setCollider, removeCollider } from '../scene/colliders'
import { ModelBoundary } from '../scene/ModelBoundary'
import { playerPosition, isPlayerGrounded } from '../player/playerState'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'
import { getLoadingSnapshot } from '../loading/loadingState'
import { registerDebugKey } from '../debug/debugKeys'
import { setAlarm } from '../audio/soundManager'
import { SinkingDoor } from './SinkingDoor'
import {
  getAnswerProgress,
  getMirrorRound,
  isAlarmActive,
  isMemoryLit,
  isMirrorGhostActive,
  isMirrorSolved,
  setMirrorGhostActive,
  subscribeMirror,
  updateMirror,
} from './mirrorState'
import {
  ANSWER_PLATE_PAIRS,
  BEACON_OFFSET_Z,
  BEACON_WALL_X,
  BEACON_Y,
  CANDIDATE_COUNT,
  CHOICE_PEDESTALS,
  FLOOR_Y,
  MEMORY_LAYOUTS,
  MEMORY_PLATES,
  MIRROR_DOOR_HEIGHT,
  MIRROR_DOOR_WIDTH,
  MIRROR_DOOR_X,
  MIRROR_DOOR_Z,
  MIRROR_OBJECT_KINDS,
  MIRROR_PLATE_HEIGHT,
  MIRROR_PLATE_PRESSED_HEIGHT,
  MIRROR_PLATE_RADIUS,
  MIRROR_PLATE_SIZE,
  PEDESTAL_HEIGHT,
  PEDESTAL_SIZE,
  PLATE_LABEL_HEIGHT,
} from './mirrorConfig'

type Spot = { x: number; z: number }

// Au-delà, l'autre joueur est considéré comme déconnecté
const REMOTE_TIMEOUT_MS = 2000
// Sous le sol : objets "visibles" pour Three.js mais jamais vus (voir
// WarmupShelf)
const HIDDEN_Y = -50

const standMaterial = new THREE.MeshStandardMaterial({ color: '#4a4a48', roughness: 0.8 })
const plateMaterial = new THREE.MeshStandardMaterial({ color: '#8a8a8a', roughness: 0.6, metalness: 0.3 })

// Pendant l'écran de chargement, tout reste visible : SceneWarmup compile
// alors les shaders des objets qui seront cachés dans le noir ensuite
// (sinon : à-coup à leur première apparition).
function isLoading() {
  return getLoadingSnapshot().phase !== 'entered'
}

// --- Qui est sur quelle plaque -------------------------------------------------

function isNear(spot: Spot, x: number, z: number) {
  return Math.hypot(x - spot.x, z - spot.z) <= MIRROR_PLATE_RADIUS
}

function localOn(spot: Spot) {
  return isPlayerGrounded() && isNear(spot, playerPosition.x, playerPosition.z)
}

// Position seulement (l'état "au sol" n'est pas envoyé sur le réseau)
function remoteOn(spot: Spot) {
  const remote = getRemoteState()
  return remote !== null && getRemoteStateAge() < REMOTE_TIMEOUT_MS && isNear(spot, remote.x, remote.z)
}

// Occupation de chaque plaque, calculée une fois par frame par MirrorLogic
// et lue par les plaques pour s'enfoncer.
const occupancy = {
  memoryA: false,
  memoryB: false,
  answers: Array.from({ length: CANDIDATE_COUNT }, () => ({ west: false, east: false })),
}

// --- Plaque -------------------------------------------------------------------

function Plate({ spot, isOccupied }: { spot: Spot; isOccupied: () => boolean }) {
  const meshRef = useRef<THREE.Mesh>(null)

  useFrame(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const height = isOccupied() ? MIRROR_PLATE_PRESSED_HEIGHT : MIRROR_PLATE_HEIGHT
    mesh.scale.y = height / MIRROR_PLATE_HEIGHT
    mesh.position.y = FLOOR_Y + height / 2
  })

  return (
    <mesh ref={meshRef} position={[spot.x, FLOOR_Y + MIRROR_PLATE_HEIGHT / 2, spot.z]} material={plateMaterial} receiveShadow>
      <boxGeometry args={[MIRROR_PLATE_SIZE, MIRROR_PLATE_HEIGHT, MIRROR_PLATE_SIZE]} />
    </mesh>
  )
}

// --- Panneau "plaque de pression" ---------------------------------------------
// La salle de mémoire est noire : un panneau lumineux clignotant flotte
// au-dessus de la plaque pour qu'on sache où se placer. Texte dessiné une
// fois dans un canvas (pas de police à télécharger), affiché en "sprite"
// (toujours tourné vers la caméra).

function makeLabelTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 160
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = '#f2e6ad'
    ctx.lineWidth = 4
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12)
    ctx.fillStyle = '#f2e6ad'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 46px monospace'
    ctx.fillText('PLAQUE DE PRESSION', canvas.width / 2, 60)
    ctx.font = 'bold 40px monospace'
    ctx.fillText('▼', canvas.width / 2, 118)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function PlateLabel({ spot }: { spot: Spot }) {
  const material = useMemo(
    () => new THREE.SpriteMaterial({ map: makeLabelTexture(), transparent: true, depthWrite: false, toneMapped: false }),
    [],
  )
  const spriteRef = useRef<THREE.Sprite>(null)

  // Clignote tant que la salle est noire ; inutile une fois allumée
  useFrame(() => {
    const sprite = spriteRef.current
    if (!sprite) return
    const now = performance.now() / 1000
    sprite.visible = isLoading() || !isMemoryLit(now)
    sprite.material.opacity = Math.sin(now * 5) > 0 ? 1 : 0.35
  })

  return (
    <sprite ref={spriteRef} material={material} position={[spot.x, FLOOR_Y + PLATE_LABEL_HEIGHT, spot.z]} scale={[1.2, 0.375, 1]} />
  )
}

// --- Objets (modèles 3D) ------------------------------------------------------

type MirrorModelProps = {
  kind: number
  position: [number, number, number]
  yaw?: number
  // Candidat de la salle du choix : s'illumine pendant le compte à rebours
  glowIndex?: number
  // Obstacle au sol (objets des salles de mémoire)
  colliderId?: string
}

const GLOW_COLOR = new THREE.Color('#fff2c8')
const CANDIDATE_GLOW = 0.9

function MirrorModel({ kind, position, yaw = 0, glowIndex, colliderId }: MirrorModelProps) {
  const definition = MIRROR_OBJECT_KINDS[kind]
  const { scene } = useGLTF(definition.model)

  // Copie du modèle redressée, à la bonne hauteur, centrée, base à y = 0.
  // Un candidat reçoit ses propres copies de matériaux (pour briller seul).
  const { model, footprint, glowMaterials } = useMemo(() => {
    const clone = scene.clone(true)
    const upright = new THREE.Group()
    upright.add(clone)
    if (definition.uprightX) upright.rotation.x = definition.uprightX
    upright.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(upright).getSize(new THREE.Vector3())
    upright.scale.setScalar(definition.height / size.y)
    upright.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(upright)
    const center = box.getCenter(new THREE.Vector3())
    upright.position.set(-center.x, -box.min.y, -center.z)

    const glowMaterials: THREE.MeshStandardMaterial[] = []
    if (glowIndex !== undefined) {
      clone.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (!mesh.isMesh) return
        const copy = (mesh.material as THREE.MeshStandardMaterial).clone()
        copy.emissive.copy(GLOW_COLOR)
        copy.emissiveIntensity = 0
        mesh.material = copy
        glowMaterials.push(copy)
      })
    }
    const finalSize = box.getSize(new THREE.Vector3())
    return { model: upright, footprint: Math.max(finalSize.x, finalSize.z), glowMaterials }
  }, [scene, definition, glowIndex])

  const glowRef = useRef<THREE.MeshStandardMaterial[]>([])
  useEffect(() => {
    glowRef.current = glowMaterials
    return () => glowMaterials.forEach((material) => material.dispose())
  }, [glowMaterials])

  useFrame(() => {
    if (glowIndex === undefined) return
    const intensity = getAnswerProgress(glowIndex) * CANDIDATE_GLOW
    glowRef.current.forEach((material) => {
      material.emissiveIntensity = intensity
    })
  })

  // Collider carré englobant l'objet (quelle que soit sa rotation)
  const [x, , z] = position
  useEffect(() => {
    if (!colliderId) return
    const half = footprint / 2
    setCollider(colliderId, {
      minX: x - half,
      maxX: x + half,
      minZ: z - half,
      maxZ: z + half,
      topY: FLOOR_Y + definition.height,
    })
    return () => removeCollider(colliderId)
  }, [colliderId, x, z, footprint, definition])

  return (
    <group position={position} rotation={[0, yaw, 0]}>
      <primitive object={model} />
    </group>
  )
}

function SafeMirrorModel(props: MirrorModelProps) {
  return (
    <ModelBoundary name={MIRROR_OBJECT_KINDS[props.kind].model}>
      <MirrorModel {...props} />
    </ModelBoundary>
  )
}

// Un exemplaire de chaque sorte sous le sol, en permanence : leurs shaders
// sont compilés pendant le chargement même si la première distribution ne
// les utilise pas (même principe que le monstre du jumpscare).
function WarmupShelf() {
  return (
    <>
      {MIRROR_OBJECT_KINDS.map((_, kind) => (
        <SafeMirrorModel key={kind} kind={kind} position={[MIRROR_DOOR_X, HIDDEN_Y, MIRROR_DOOR_Z]} />
      ))}
    </>
  )
}

// --- Salles de mémoire ----------------------------------------------------------
// Objets posés au sol selon une des dispositions tirées (voir
// MEMORY_LAYOUTS). Ils ne sont visibles que pendant l'éclairage : même dans
// la pénombre ambiante, on ne doit pas pouvoir les deviner.

function MemoryRoom({ room }: { room: 'a' | 'b' }) {
  const round = useSyncExternalStore(subscribeMirror, getMirrorRound)
  const kinds = room === 'a' ? round.roomA : round.roomB
  const layout = MEMORY_LAYOUTS[room][room === 'a' ? round.layoutA : round.layoutB]
  const plate = MEMORY_PLATES[room]
  const objectsRef = useRef<THREE.Group>(null)

  useFrame(() => {
    const group = objectsRef.current
    if (group) group.visible = isLoading() || isMemoryLit(performance.now() / 1000)
  })

  return (
    <>
      <Plate spot={plate} isOccupied={() => (room === 'a' ? occupancy.memoryA : occupancy.memoryB)} />
      <PlateLabel spot={plate} />
      <group ref={objectsRef}>
        {layout.map((spot, i) => (
          <SafeMirrorModel
            // La clé change avec la distribution : nouveaux objets, nouveaux colliders
            key={`${round.id}-${i}`}
            kind={kinds[i]}
            position={[spot.x, FLOOR_Y, spot.z]}
            yaw={spot.yaw}
            colliderId={`mirror-object-${room}-${i}`}
          />
        ))}
      </group>
    </>
  )
}

// --- Salle du choix --------------------------------------------------------------

function Pedestal({ id, spot }: { id: string; spot: Spot }) {
  useEffect(() => {
    const half = PEDESTAL_SIZE / 2
    setCollider(id, {
      minX: spot.x - half,
      maxX: spot.x + half,
      minZ: spot.z - half,
      maxZ: spot.z + half,
      topY: FLOOR_Y + PEDESTAL_HEIGHT,
    })
    return () => removeCollider(id)
  }, [id, spot])

  return (
    <mesh position={[spot.x, FLOOR_Y + PEDESTAL_HEIGHT / 2, spot.z]} material={standMaterial} castShadow receiveShadow>
      <boxGeometry args={[PEDESTAL_SIZE, PEDESTAL_HEIGHT, PEDESTAL_SIZE]} />
    </mesh>
  )
}

function ChoiceRoom() {
  const round = useSyncExternalStore(subscribeMirror, getMirrorRound)

  return (
    <>
      {CHOICE_PEDESTALS.map((pedestal, i) => (
        <group key={i}>
          <Pedestal id={`mirror-pedestal-${i}`} spot={pedestal} />
          <SafeMirrorModel
            key={`${round.id}-${i}`}
            kind={round.candidates[i]}
            position={[pedestal.x, FLOOR_Y + PEDESTAL_HEIGHT, pedestal.z]}
            // Face à l'entrée de la salle (ouest)
            yaw={-Math.PI / 2}
            glowIndex={i}
          />
          <Plate spot={ANSWER_PLATE_PAIRS[i].west} isOccupied={() => occupancy.answers[i].west} />
          <Plate spot={ANSWER_PLATE_PAIRS[i].east} isOccupied={() => occupancy.answers[i].east} />
        </group>
      ))}
    </>
  )
}

// --- Porte et gyrophares ----------------------------------------------------------
// Gyrophares : modèle "Alarm Light" (voir CREDITS.md). Le globe et l'ampoule
// s'allument en rouge pendant l'alarme (émission de leurs copies de
// matériaux : une simple valeur, pas de recompilation).

const ALARM_LIGHT_PATH = '/models/props/alarm_light.glb'
const ALARM_LIGHT_HEIGHT = 0.45
const ALARM_RED = new THREE.Color('#ff1a0d')
const ALARM_GLOW = 4
// Matériaux du modèle qui s'allument : l'ampoule et le verre
const GLOWING_PARTS = ['Lumina', 'Geam']

function AlarmLightModel() {
  const { scene } = useGLTF(ALARM_LIGHT_PATH)

  // Le modèle dépasse de sa plaque de fixation vers +X : plaque ramenée à
  // x = 0, haut à y = 0, centré en z (le groupe parent le tourne vers la
  // salle et le colle au mur).
  const { model, glowMaterials } = useMemo(() => {
    const clone = scene.clone(true)
    const glowMaterials: THREE.MeshStandardMaterial[] = []
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const source = mesh.material as THREE.MeshStandardMaterial
      if (!GLOWING_PARTS.some((part) => source.name.startsWith(part))) return
      const copy = source.clone()
      copy.emissive.copy(ALARM_RED)
      copy.emissiveIntensity = 0
      mesh.material = copy
      glowMaterials.push(copy)
    })
    const size = new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3())
    clone.scale.setScalar(ALARM_LIGHT_HEIGHT / size.y)
    const box = new THREE.Box3().setFromObject(clone)
    clone.position.set(-box.min.x, -box.max.y, -(box.min.z + box.max.z) / 2)
    return { model: clone, glowMaterials }
  }, [scene])

  const glowRef = useRef<THREE.MeshStandardMaterial[]>([])
  useEffect(() => {
    glowRef.current = glowMaterials
  }, [glowMaterials])

  useFrame(() => {
    const now = performance.now() / 1000
    const on = isAlarmActive(now) && Math.sin(now * 18) > 0
    glowRef.current.forEach((material) => {
      material.emissiveIntensity = on ? ALARM_GLOW : 0
    })
  })

  return <primitive object={model} />
}

function DoorAndBeacons() {
  const solved = useSyncExternalStore(subscribeMirror, isMirrorSolved)

  return (
    <>
      <SinkingDoor
        id="mirror-door"
        x={MIRROR_DOOR_X}
        z={MIRROR_DOOR_Z}
        width={MIRROR_DOOR_WIDTH}
        height={MIRROR_DOOR_HEIGHT}
        open={solved}
      />
      {/* Demi-tour : le gyrophare dépasse du mur vers la salle (-X) */}
      {[-1, 1].map((side) => (
        <group key={side} position={[BEACON_WALL_X, BEACON_Y, MIRROR_DOOR_Z + side * BEACON_OFFSET_Z]} rotation={[0, Math.PI, 0]}>
          <ModelBoundary name={ALARM_LIGHT_PATH}>
            <AlarmLightModel />
          </ModelBoundary>
        </group>
      ))}
    </>
  )
}

// --- Logique, chaque frame ----------------------------------------------------------

// Dev : la bonne réponse dans la console, à chaque distribution
function logAnswer() {
  if (!import.meta.env.DEV) return
  const round = getMirrorRound()
  console.log(`[debug] énigme 7, distribution ${round.id} : intrus = ${MIRROR_OBJECT_KINDS[round.intruder].name}`)
}

function MirrorLogic() {
  useEffect(() => {
    logAnswer()
    const unsubscribe = subscribeMirror(logAnswer)
    return () => {
      unsubscribe()
    }
  }, [])

  useFrame((_, delta) => {
    const now = performance.now() / 1000
    const ghost = isMirrorGhostActive()

    // Le fantôme joue le coéquipier : il occupe l'autre salle de mémoire, et
    // la plaque d'en face du socle où l'on se tient.
    const localA = localOn(MEMORY_PLATES.a)
    const localB = localOn(MEMORY_PLATES.b)
    occupancy.memoryA = localA || remoteOn(MEMORY_PLATES.a) || (ghost && localB)
    occupancy.memoryB = localB || remoteOn(MEMORY_PLATES.b) || (ghost && localA)

    // Accord sur un socle : un joueur sur chacune de ses deux plaques
    const agreement = ANSWER_PLATE_PAIRS.map((pair, i) => {
      const localWest = localOn(pair.west)
      const localEast = localOn(pair.east)
      const remoteWest = remoteOn(pair.west)
      const remoteEast = remoteOn(pair.east)
      occupancy.answers[i].west = localWest || remoteWest || (ghost && localEast)
      occupancy.answers[i].east = localEast || remoteEast || (ghost && localWest)
      return (localWest && (remoteEast || ghost)) || (localEast && (remoteWest || ghost))
    })

    updateMirror(now, delta, { a: occupancy.memoryA, b: occupancy.memoryB }, agreement)
    setAlarm(isAlarmActive(now))
  })
  return null
}

export function MirrorPuzzle() {
  return (
    <>
      <MirrorLogic />
      <WarmupShelf />
      <MemoryRoom room="a" />
      <MemoryRoom room="b" />
      <ChoiceRoom />
      <DoorAndBeacons />
    </>
  )
}

// Debug énigme 7 : un fantôme joue le coéquipier (il occupe l'autre salle de
// mémoire et la plaque d'en face du socle où l'on se tient). La bonne
// réponse est affichée dans la console à chaque distribution.
registerDebugKey('Digit7', 'Énigme 7 : fantôme coéquipier (on/off)', () => {
  const next = !isMirrorGhostActive()
  setMirrorGhostActive(next)
  console.log(`[debug] fantôme de l'énigme 7 ${next ? 'activé' : 'retiré'}`)
})
