import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildTiledBoxes, type TiledBox } from './tiledGeometry'
import { setGroundSurface, removeGroundSurface } from './ground'
import { setCollider, removeCollider } from './colliders'
import { POOL_THEME } from './roomThemes'
import { useSkinMaterial, getEnvironmentMap } from './skinMaterial'
import { tileTexture } from './textureUtils'
import { TileStairs, type TileStairsDef } from './TileStairs'
import { ModelBoundary } from './ModelBoundary'
import { fitModel } from './fitModel'
import { registerInteractable } from '../interaction/interactionState'
import { registerDebugKey } from '../debug/debugKeys'
import {
  playerPosition,
  getEyeHeight,
  isPlayerGrounded,
  isScriptedMoveActive,
  getScriptedMoveElapsed,
  requestScriptedMove,
  type FrontCamera,
  type ScriptedMoveOptions,
  type ScriptedPoint,
} from '../player/playerState'
import { playCircuitBuzz, playFlapLatch, playSystemStart, setGeneratorHum } from '../audio/soundManager'
import {
  A3,
  A3_EDGE_Z,
  A3_GENERATOR,
  A3_GENERATOR_SIZE,
  A3_GHOST_KEY,
  A3_LAMP,
  A3_MEZZANINE,
  A3_PIPE_BEND_START,
  A3_PIPE_LENGTH,
  A3_PIPE_MOUTH_Z,
  A3_PIPE_OUTLET_Z,
  A3_PIPE_PATH,
  A3_PIPE_RADIUS,
  A3_PIPES,
  A3_PIT,
  A3_PIT_Y,
  A3_STAIRS,
  A3_TOP_Y,
  pipeSAtV,
  samplePipe,
  type A3Pipe,
} from '../gameplay/a3Config'
import { hitA3Flap, isA3FlapPressed, isA3Solved, onA3FlapHit, subscribeA3, toggleA3Ghost } from '../gameplay/a3State'

// SALLE A3 du niveau -1 : la salle des tuyaux (voir a3Config pour la
// règle). Toute la salle est percée (RoomShell showFloor={false}) : la
// mezzanine et le fond du contrebas sont des blocs carrelés.

const F = A3_TOP_Y
const L = A3_PIT_Y
const ROOM_CENTER = { x: (A3.minX + A3.maxX) / 2, z: (A3.minZ + A3.maxZ) / 2 }

// --- Structure ---------------------------------------------------------------------

const STAIRS: TileStairsDef = {
  id: 'minus1-a3-stairs',
  bounds: A3_STAIRS,
  axis: 'z',
  highEnd: 'max',
  topY: F,
  bottomY: L,
  steps: 12,
}

// Murs percés (arche vers A2, côté minX) : face avancée d'une demi-épaisseur
const PIERCED_WALL_HALF = 0.15
const SKIN = 0.1

function structureBoxes(): TiledBox[] {
  const box = (b: { minX: number; maxX: number; minZ: number; maxZ: number }, minY: number, maxY: number): TiledBox => ({ ...b, minY, maxY })
  return [
    box(A3_MEZZANINE, L, F),
    box(A3_PIT, L - 0.2, L),
    // Parois du contrebas sous le niveau du sol (le mur de RoomShell commence
    // au sol)
    box({ minX: A3.minX, maxX: A3.maxX, minZ: A3.minZ - SKIN, maxZ: A3.minZ }, L, F),
    box({ minX: A3.minX, maxX: A3.minX + PIERCED_WALL_HALF, minZ: A3.minZ, maxZ: A3_EDGE_Z }, L, F),
    box({ minX: A3.maxX, maxX: A3.maxX + SKIN, minZ: A3.minZ, maxZ: A3_EDGE_Z }, L, F),
  ]
}

const SURFACES = [
  { id: 'minus1-a3-mezzanine', bounds: A3_MEZZANINE, y: F },
  { id: 'minus1-a3-pit', bounds: A3_PIT, y: L },
]

function Structure() {
  const geometry = useMemo(() => buildTiledBoxes(structureBoxes()), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useSkinMaterial(POOL_THEME.floor, 1, 1, ROOM_CENTER)

  useEffect(() => {
    SURFACES.forEach(({ id, bounds, y }) => setGroundSurface(id, { bounds, y }))
    return () => SURFACES.forEach(({ id }) => removeGroundSurface(id))
  }, [])

  return (
    <>
      <mesh geometry={geometry} material={material} receiveShadow />
      <TileStairs def={STAIRS} lightAt={ROOM_CENTER} />
    </>
  )
}

// --- Garde-corps au bord de la mezzanine (interrompu par les tuyaux) ------------------

const RAIL_HEIGHT = 1
const RAIL_RADIUS = 0.025
const RAIL_SEGMENTS: [number, number][] = [
  [0.15, 2.3],
  [3.7, 6.3],
  [7.7, 8.6],
]

function Railing() {
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8d9296', metalness: 0.6, roughness: 0.45 }), [])
  useEffect(() => () => material.dispose(), [material])
  const geometry = useMemo(() => {
    const parts: THREE.BufferGeometry[] = []
    const z = A3_EDGE_Z + 0.08
    for (const [u0, u1] of RAIL_SEGMENTS) {
      const x0 = A3.minX + u0
      const x1 = A3.minX + u1
      const posts = Math.max(1, Math.ceil((x1 - x0) / 1.2))
      for (let i = 0; i <= posts; i++) {
        const post = new THREE.CylinderGeometry(RAIL_RADIUS, RAIL_RADIUS, RAIL_HEIGHT, 8)
        post.translate(x0 + ((x1 - x0) * i) / posts, F + RAIL_HEIGHT / 2, z)
        parts.push(post)
      }
      for (const y of [F + 0.5, F + RAIL_HEIGHT]) {
        const rail = new THREE.CylinderGeometry(RAIL_RADIUS, RAIL_RADIUS, x1 - x0, 8)
        rail.rotateZ(Math.PI / 2)
        rail.translate((x0 + x1) / 2, y, z)
        parts.push(rail)
      }
    }
    const merged = mergeGeometries(parts)
    parts.forEach((part) => part.dispose())
    return merged
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])

  useEffect(() => {
    const ids = RAIL_SEGMENTS.map(([u0, u1], i) => {
      const id = `minus1-a3-rail-${i}`
      setCollider(id, {
        minX: A3.minX + u0,
        maxX: A3.minX + u1,
        minZ: A3_EDGE_Z + 0.04,
        maxZ: A3_EDGE_Z + 0.12,
        topY: F + RAIL_HEIGHT,
        blocksCamera: false,
      })
      return id
    })
    return () => ids.forEach((id) => removeCollider(id))
  }, [])

  return <mesh geometry={geometry} material={material} />
}

// --- Tuyaux ------------------------------------------------------------------------------
// Un tube d'acier rouillé ouvert aux deux bouts (on voit son intérieur
// depuis la caméra de face), qui suit l'axe calculé dans a3Config, cerclé
// de brides

const RUST_TEXTURES = [
  '/textures/grate/rusty_metal_color.jpg',
  '/textures/grate/rusty_metal_normal.jpg',
]

// Point monde de l'axe d'un tuyau, à l'abscisse curviligne s
function pipePoint(pipe: A3Pipe, s: number, out = new THREE.Vector3()) {
  const sample = samplePipe(s)
  return out.set(pipe.x, sample.y, A3.minZ + sample.v)
}

function usePipeMaterial() {
  const [color, normal] = useTexture(RUST_TEXTURES)
  const material = useMemo(() => {
    const around = (2 * Math.PI * A3_PIPE_RADIUS) / 1.2
    const along = A3_PIPE_LENGTH / 1.2
    // Phong plutôt que Standard : grandes surfaces vues de près et des deux
    // côtés (voir skinMaterial), pour un rendu équivalent
    return new THREE.MeshPhongMaterial({
      map: tileTexture(color, around, along),
      normalMap: tileTexture(normal, around, along, THREE.NoColorSpace),
      specular: new THREE.Color('#3a3a3a'),
      shininess: 25,
      side: THREE.DoubleSide,
    })
  }, [color, normal])
  useEffect(() => () => material.dispose(), [material])
  return material
}

const flangeMaterial = new THREE.MeshStandardMaterial({ color: '#4a3b31', metalness: 0.5, roughness: 0.6 })
// Brides : à la bouche, au début du coude, au milieu de la pente, à la sortie
const FLANGE_AT = [0.02, A3_PIPE_BEND_START, A3_PIPE_LENGTH / 2 + 0.6, A3_PIPE_LENGTH - 0.02]

function Pipe({ pipe }: { pipe: A3Pipe }) {
  const material = usePipeMaterial()
  const geometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      A3_PIPE_PATH.filter((_, i) => i % 2 === 0 || i === A3_PIPE_PATH.length - 1).map(
        (sample) => new THREE.Vector3(pipe.x, sample.y, A3.minZ + sample.v),
      ),
    )
    return new THREE.TubeGeometry(curve, 160, A3_PIPE_RADIUS, 28, false)
  }, [pipe])
  useEffect(() => () => geometry.dispose(), [geometry])

  // Brides : anneaux perpendiculaires à l'axe
  const flanges = useMemo(
    () =>
      FLANGE_AT.map((s) => {
        const point = pipePoint(pipe, s)
        const ahead = pipePoint(pipe, s + 0.05).sub(pipePoint(pipe, s - 0.05)).normalize()
        const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), ahead)
        return { point, quaternion }
      }),
    [pipe],
  )

  useEffect(() => {
    // Tout le tuyau est un obstacle (tunnel posé sur la mezzanine, puis
    // descente et sortie dans le contrebas)
    const id = `minus1-a3-pipe-${pipe.index}`
    setCollider(id, {
      minX: pipe.x - A3_PIPE_RADIUS - 0.02,
      maxX: pipe.x + A3_PIPE_RADIUS + 0.02,
      minZ: A3_PIPE_OUTLET_Z - 0.05,
      maxZ: A3_PIPE_MOUTH_Z + 0.05,
      topY: F + 2 * A3_PIPE_RADIUS + 0.05,
    })
    return () => removeCollider(id)
  }, [pipe])

  return (
    <>
      <mesh geometry={geometry} material={material} />
      {flanges.map(({ point, quaternion }, i) => (
        <mesh key={i} position={point} quaternion={quaternion} material={flangeMaterial}>
          <torusGeometry args={[A3_PIPE_RADIUS + 0.03, 0.05, 8, 32]} />
        </mesh>
      ))}
    </>
  )
}

// --- Glissade ----------------------------------------------------------------------------
// Durée fixe de l'appui sur E au clapet, quelle que soit la position de
// départ : se synchroniser, c'est sauter en même temps

const STEP_TO_MOUTH = 0.3
const SIT_DOWN = 0.35
const INSIDE_TIME = 2.4
const FLOOR_SLIDE = 0.5
const STAND_UP = 0.45
// Instant (depuis l'appui) où le joueur heurte le clapet
const HIT_TIME = STEP_TO_MOUTH + SIT_DOWN + INSIDE_TIME + FLOOR_SLIDE
const SIT_ANIMATION_SPEED = 1.6
const SIT_EYE_HEIGHT = 0.85
const ENTER_DISTANCE = 1.3
// Assis (clip « sitdodge »), le bassin est à ~0,4 m au-dessus de l'origine
// du modèle et les jambes partent devant à hauteur de cette origine : sur
// le plat, on ne descend l'origine que de FLAT_DROP sous la surface (les
// bottes restent au sol) ; dans la pente, de SLOPE_DROP (les fesses
// touchent la pente, les jambes passent au-dessus d'elle)
const FLAT_DROP = 0.12
const SLOPE_DROP = 0.3
// La caméra de face suit l'axe du tuyau, CAMERA_AHEAD m plus loin que le
// personnage (elle reste donc dans le tuyau, même dans les coudes)
const CAMERA_AHEAD = 1.3
const CAMERA_TARGET_HEIGHT = 0.65
// Pas de côté après s'être relevé : hors de l'axe du tuyau (sinon la caméra,
// derrière lui, butte contre le tuyau)
const STEP_ASIDE = 0.85

// Pieds du personnage assis dans le tuyau, à l'abscisse s
function seatedFeetY(s: number) {
  const sample = samplePipe(s)
  const steepness = Math.sin(sample.angle) / Math.sin(Math.PI / 3)
  const drop = FLAT_DROP + (SLOPE_DROP - FLAT_DROP) * steepness
  return sample.y - A3_PIPE_RADIUS / Math.cos(sample.angle) - drop
}

function insideCamera(pipe: A3Pipe): FrontCamera {
  return {
    height: CAMERA_TARGET_HEIGHT,
    place: (_x, _feetY, z, out) => {
      const s = pipeSAtV(z - A3.minZ) + CAMERA_AHEAD
      pipePoint(pipe, s, out)
      out.y += 0.05
      out.z = Math.max(out.z, A3.minZ + 0.35)
    },
  }
}

// À la sortie, vu de trois quarts depuis le côté qui donne vers le milieu
// de la salle (plus de place devant lui : le mur est tout près)
function exitCamera(pipe: A3Pipe): FrontCamera {
  const side = pipe.x < (A3.minX + A3.maxX) / 2 ? 1 : -1
  return {
    height: 0.6,
    place: (x, feetY, z, out) => {
      out.set(x + side * 1.4, Math.max(feetY, L) + 1.1, Math.max(A3.minZ + 0.35, z - 0.7))
    },
  }
}

function buildPipeRide(pipe: A3Pipe, here: ScriptedPoint) {
  // Face au tunnel (vers -Z) : yaw 0
  const facingYaw = 0
  const side = pipe.x < (A3.minX + A3.maxX) / 2 ? 1 : -1
  const sit: ScriptedMoveOptions = {
    animation: 'sitdodge',
    facingYaw,
    animationTimeScale: SIT_ANIMATION_SPEED,
    eyeHeight: SIT_EYE_HEIGHT,
    frontCamera: insideCamera(pipe),
    passThrough: true,
  }
  const inside: ScriptedMoveOptions = { ...sit, hidden: true }
  const expelled: ScriptedMoveOptions = { ...sit, frontCamera: exitCamera(pipe) }
  const at = (s: number): ScriptedPoint => ({ x: pipe.x, z: A3.minZ + samplePipe(s).v, feetY: seatedFeetY(s) })
  let t = 0
  const points: ScriptedPoint[] = [
    { ...here, t, segment: { animation: 'walk', facingYaw } },
    // Devant la bouche, puis assis à l'entrée du tunnel
    { x: pipe.x, z: A3_PIPE_MOUTH_Z + 0.35, feetY: F, t: (t += STEP_TO_MOUTH), segment: sit },
    { ...at(0), t: (t += SIT_DOWN), segment: inside },
  ]
  // Dans le tuyau : lent dans le tunnel droit, puis de plus en plus vite
  const start = t
  const steps = 40
  for (let i = 1; i <= steps; i++) {
    const p = i / steps
    points.push({ ...at(A3_PIPE_LENGTH * Math.pow(p, 1.8)), t: start + INSIDE_TIME * p, segment: inside })
  }
  t = start + INSIDE_TIME
  // Expulsé : il glisse encore au sol (en ralentissant) jusqu'au clapet
  points[points.length - 1].segment = expelled
  const slideFrom = A3_PIPE_OUTLET_Z
  const slideTo = pipe.landing.z
  for (let i = 1; i <= 6; i++) {
    const p = i / 6
    const eased = 1 - (1 - p) * (1 - p)
    points.push({ x: pipe.x, z: slideFrom + (slideTo - slideFrom) * eased, feetY: L - FLAT_DROP, t: t + FLOOR_SLIDE * p, segment: expelled })
  }
  t += FLOOR_SLIDE
  // Se relever (toujours vu de trois quarts), puis un pas de côté : la
  // caméra revient derrière lui
  points[points.length - 1].segment = { animation: 'idle', facingYaw, frontCamera: exitCamera(pipe), passThrough: true }
  points.push({ x: pipe.x, z: pipe.landing.z + 0.1, feetY: L, t: (t += STAND_UP), segment: { animation: 'walk', facingYaw } })
  points.push({ x: pipe.x + side * STEP_ASIDE, z: pipe.landing.z + 0.15, feetY: L, t: (t += 0.6) })
  return { points, duration: t }
}

// Glissade en cours du joueur local : tuyau, et clapet déjà touché ?
const rideState: { current: { pipe: number; hit: boolean } | null } = { current: null }

function PipeEntrance({ pipe }: { pipe: A3Pipe }) {
  const [onTop, setOnTop] = useState(false)
  const onTopRef = useRef(false)
  useFrame(() => {
    const next = isPlayerGrounded() && Math.abs(playerPosition.y - getEyeHeight() - F) < 0.4
    if (next !== onTopRef.current) {
      onTopRef.current = next
      setOnTop(next)
    }
  })

  useEffect(() => {
    if (!onTop) return
    return registerInteractable({
      id: `minus1-a3-pipe-${pipe.index}`,
      x: pipe.stand.x,
      z: pipe.stand.z,
      maxDistance: ENTER_DISTANCE,
      label: 'Glisser dans le tuyau',
      onInteract: () => {
        if (isScriptedMoveActive()) return
        const here = { x: playerPosition.x, z: playerPosition.z, feetY: playerPosition.y - getEyeHeight() }
        const move = buildPipeRide(pipe, here)
        rideState.current = { pipe: pipe.index, hit: false }
        requestScriptedMove(move.points, move.duration)
      },
    })
  }, [onTop, pipe])

  return null
}

// --- Clapets et circuit ----------------------------------------------------------------

const FLAP_WIDTH = 0.55
const FLAP_HEIGHT = 0.45
const FLAP_Y = L + 0.12
// Écarté du mur au repos, plaqué contre lui quand il est enfoncé
const FLAP_REST_ANGLE = -0.45
const FLAP_SPEED = 10

const frameMaterial = new THREE.MeshStandardMaterial({ color: '#3c4246', metalness: 0.6, roughness: 0.45 })
const plateMaterial = new THREE.MeshStandardMaterial({ color: '#b8860b', metalness: 0.5, roughness: 0.4 })

function Flap({ pipe }: { pipe: A3Pipe }) {
  const hingeRef = useRef<THREE.Group>(null)
  useFrame((_, delta) => {
    const hinge = hingeRef.current
    if (!hinge) return
    const target = isA3FlapPressed(pipe.index) ? 0 : FLAP_REST_ANGLE
    hinge.rotation.x = THREE.MathUtils.damp(hinge.rotation.x, target, FLAP_SPEED, delta)
  })
  return (
    <group position={[pipe.flap.x, FLAP_Y, pipe.flap.z]}>
      {/* Cadre fixé au mur */}
      <mesh position={[0, FLAP_HEIGHT / 2, 0.02]} material={frameMaterial}>
        <boxGeometry args={[FLAP_WIDTH + 0.12, FLAP_HEIGHT + 0.12, 0.04]} />
      </mesh>
      {/* Plaque, articulée en haut */}
      <group ref={hingeRef} position={[0, FLAP_HEIGHT, 0.06]} rotation={[FLAP_REST_ANGLE, 0, 0]}>
        <mesh position={[0, -FLAP_HEIGHT / 2, 0.015]} material={plateMaterial}>
          <boxGeometry args={[FLAP_WIDTH, FLAP_HEIGHT, 0.03]} />
        </mesh>
      </group>
    </group>
  )
}

// Circuit peint sur le mur : une branche par clapet, qui monte puis
// rejoint le voyant central. Branche allumée tant que son clapet est
// enfoncé ; voyant vert une fois le circuit fermé (la pompe est repartie).
const BRANCH_Y = A3_LAMP.y
const BRANCH_THICKNESS = 0.06
const BRANCH_ON = new THREE.Color('#ffb547')
const LAMP_OFF = new THREE.Color('#ff2414')
const LAMP_ON = new THREE.Color('#2dff5a')

function Branch({ pipe }: { pipe: A3Pipe }) {
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2a2a2a', emissive: BRANCH_ON, emissiveIntensity: 0 }), [])
  useEffect(() => () => material.dispose(), [material])
  const materialRef = useRef(material)
  useEffect(() => {
    materialRef.current = material
  }, [material])
  useFrame(() => {
    materialRef.current.emissiveIntensity = isA3FlapPressed(pipe.index) ? 2 : 0
  })
  const z = A3.minZ + 0.012
  const bottom = FLAP_Y + FLAP_HEIGHT + 0.08
  const horizontal = Math.abs(A3_LAMP.x - pipe.x)
  return (
    <>
      <mesh position={[pipe.x, (bottom + BRANCH_Y) / 2, z]} material={material}>
        <boxGeometry args={[BRANCH_THICKNESS, BRANCH_Y - bottom, 0.02]} />
      </mesh>
      <mesh position={[(pipe.x + A3_LAMP.x) / 2, BRANCH_Y, z]} material={material}>
        <boxGeometry args={[horizontal, BRANCH_THICKNESS, 0.02]} />
      </mesh>
    </>
  )
}

// Voyant : applique murale grillagée (« Industrial Caged Sconce », Poly
// Haven). Sa texture d'émission ne couvre que le verre : on lui donne la
// couleur du voyant, rouge (circuit ouvert) puis vert (système reparti).
const LAMP_PATH = '/models/props/caged_lamp.glb'
const LAMP_NODE = 'industrial_caged_sconce_a'
const LAMP_SCALE = 1.6

function CircuitLampModel() {
  const { scene } = useGLTF(LAMP_PATH)
  const { model, material } = useMemo(() => {
    const source = scene.getObjectByName(LAMP_NODE)
    const model = source ? source.clone(true) : new THREE.Group()
    model.position.set(0, 0, 0)
    let material: THREE.MeshStandardMaterial | null = null
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const clone = (mesh.material as THREE.MeshStandardMaterial).clone()
      clone.emissive = LAMP_OFF.clone()
      clone.emissiveIntensity = 1.5
      mesh.material = clone
      material = clone
    })
    return { model, material: material as THREE.MeshStandardMaterial | null }
  }, [scene])
  useEffect(() => () => material?.dispose(), [material])
  const materialRef = useRef(material)
  useEffect(() => {
    materialRef.current = material
  }, [material])
  useFrame(() => {
    const current = materialRef.current
    if (!current) return
    const solved = isA3Solved()
    current.emissive.copy(solved ? LAMP_ON : LAMP_OFF)
    current.emissiveIntensity = solved ? 2.5 : 1.5
  })
  return <primitive object={model} scale={LAMP_SCALE} />
}

function CircuitLamp() {
  // Le modèle est posé contre le plan z = 0 (sa platine) : contre le mur minZ
  return (
    <group position={[A3_LAMP.x, A3_LAMP.y - 0.1 * LAMP_SCALE, A3.minZ]}>
      <ModelBoundary name={LAMP_PATH}>
        <CircuitLampModel />
      </ModelBoundary>
    </group>
  )
}

// --- Générateur ------------------------------------------------------------------------
// Groupe électrogène (le même modèle que la pompe de la salle A2, plus
// grand), à l'arrêt tant que le circuit est ouvert. Circuit fermé : il
// démarre (secousses irrégulières qui s'emballent), puis tourne en continu ;
// son câble, jusqu'au circuit du mur, s'allume. C'est l'énergie qui manquait
// à la salle finale.

const GENERATOR_PATH = '/models/props/pump_motor.glb'
const GENERATOR_HEIGHT = 0.95
// Démarrage : secousses fortes et hachées, puis régime stable
const GENERATOR_START_TIME = 1.6
// Reflets de la pièce d'environnement : sans eux, ses parties métalliques
// paraissent noires (comme le métal de l'ascenseur, voir skinMaterial)
const GENERATOR_ENV_INTENSITY = 0.8

// Copie du modèle avec ses propres matériaux (ceux de la pompe de A2 ne
// changent pas)
function GeneratorModel() {
  const gl = useThree((state) => state.gl)
  const { scene } = useGLTF(GENERATOR_PATH)
  const { model, materials } = useMemo(() => {
    const model = fitModel(scene, { height: GENERATOR_HEIGHT })
    const materials: THREE.Material[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const material = (mesh.material as THREE.MeshStandardMaterial).clone()
      material.envMap = getEnvironmentMap(gl)
      material.envMapIntensity = GENERATOR_ENV_INTENSITY
      mesh.material = material
      materials.push(material)
    })
    return { model, materials }
  }, [scene, gl])
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  return <primitive object={model} />
}

function Generator() {
  const shakeRef = useRef<THREE.Group>(null)
  const startedAt = useRef<number | null>(isA3Solved() ? -Infinity : null)
  useEffect(
    () =>
      subscribeA3(() => {
        if (isA3Solved() && startedAt.current === null) startedAt.current = performance.now()
      }),
    [],
  )
  useEffect(() => {
    setCollider('minus1-a3-generator', {
      minX: A3_GENERATOR.x - A3_GENERATOR_SIZE.x / 2,
      maxX: A3_GENERATOR.x + A3_GENERATOR_SIZE.x / 2,
      minZ: A3_GENERATOR.z - A3_GENERATOR_SIZE.z / 2,
      maxZ: A3_GENERATOR.z + A3_GENERATOR_SIZE.z / 2,
      topY: L + GENERATOR_HEIGHT,
    })
    return () => removeCollider('minus1-a3-generator')
  }, [])

  useFrame(({ clock }) => {
    const group = shakeRef.current
    const start = startedAt.current
    if (!group) return
    if (start === null) {
      group.position.set(0, 0, 0)
      group.rotation.set(0, 0, 0)
      return
    }
    const elapsed = (performance.now() - start) / 1000
    const t = clock.elapsedTime
    // Au démarrage : à-coups (le moteur « tousse »), de plus en plus réguliers
    const starting = elapsed < GENERATOR_START_TIME
    const cough = starting ? Math.max(0, Math.sin(elapsed * 9)) * (1 - elapsed / GENERATOR_START_TIME) : 0
    const amplitude = 0.004 + cough * 0.02
    group.position.set(Math.sin(t * 71) * amplitude, Math.abs(Math.sin(t * 53)) * amplitude, Math.sin(t * 67) * amplitude * 0.7)
    group.rotation.z = Math.sin(t * 61) * amplitude * 0.6
  })

  return (
    <group position={[A3_GENERATOR.x, L, A3_GENERATOR.z]}>
      <group ref={shakeRef}>
        <ModelBoundary name={GENERATOR_PATH}>
          <GeneratorModel />
        </ModelBoundary>
      </group>
    </group>
  )
}

// Câble du générateur : posé au sol jusqu'au mur, il y monte puis rejoint la
// branche du premier tuyau ; sombre à l'arrêt, vert une fois le générateur
// reparti
const CABLE_THICKNESS = 0.07
function GeneratorCable() {
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1c1c1c', emissive: LAMP_ON.clone(), emissiveIntensity: 0 }), [])
  useEffect(() => () => material.dispose(), [material])
  const materialRef = useRef(material)
  useEffect(() => {
    materialRef.current = material
  }, [material])
  useFrame(() => {
    materialRef.current.emissiveIntensity = isA3Solved() ? 1.8 : 0
  })
  const wallZ = A3.minZ + 0.012
  const x = A3_GENERATOR.x
  const joinX = A3_PIPES[0].x
  const floorY = L + 0.04
  const generatorBack = A3_GENERATOR.z - A3_GENERATOR_SIZE.z / 2
  return (
    <>
      {/* Au sol, du générateur au mur */}
      <mesh position={[x, floorY, (wallZ + generatorBack) / 2]} material={material}>
        <boxGeometry args={[CABLE_THICKNESS, CABLE_THICKNESS, generatorBack - wallZ]} />
      </mesh>
      {/* Le long du mur, jusqu'à la hauteur du circuit */}
      <mesh position={[x, (floorY + BRANCH_Y) / 2, wallZ]} material={material}>
        <boxGeometry args={[CABLE_THICKNESS, BRANCH_Y - floorY, 0.02]} />
      </mesh>
      {/* Puis jusqu'à la branche du premier tuyau */}
      <mesh position={[(x + joinX) / 2, BRANCH_Y, wallZ]} material={material}>
        <boxGeometry args={[joinX - x, CABLE_THICKNESS, 0.02]} />
      </mesh>
    </>
  )
}

// --- Logique (clapet touché, sons, debug) ----------------------------------------------

function volumeAt(x: number, z: number) {
  const distance = Math.hypot(playerPosition.x - x, playerPosition.z - z)
  return THREE.MathUtils.clamp(1 - (distance - 6) / 10, 0, 1)
}

function A3Logic() {
  const wasPressed = useRef([false, false])
  useEffect(() => onA3FlapHit((pipe) => playFlapLatch(volumeAt(A3_PIPES[pipe].flap.x, A3_PIPES[pipe].flap.z))), [])
  useEffect(() => {
    let wasSolved = isA3Solved()
    return subscribeA3(() => {
      if (isA3Solved() && !wasSolved) playSystemStart(volumeAt(A3_LAMP.x, A3_LAMP.z))
      wasSolved = isA3Solved()
    })
  }, [])

  useEffect(() => () => setGeneratorHum(0), [])
  useFrame(() => {
    // Générateur reparti : son moteur tourne (après le démarrage, joué par
    // playSystemStart)
    setGeneratorHum(isA3Solved() ? volumeAt(A3_GENERATOR.x, A3_GENERATOR.z) : 0)

    // Le joueur local arrive sur son clapet
    const current = rideState.current
    if (current && !current.hit) {
      const elapsed = getScriptedMoveElapsed()
      if (elapsed === null) {
        rideState.current = null
      } else if (elapsed >= HIT_TIME) {
        current.hit = true
        hitA3Flap(current.pipe)
      }
    }
    if (current && !isScriptedMoveActive()) rideState.current = null

    // Un clapet retombe sans que le circuit soit fermé : grésillement
    for (const pipe of A3_PIPES) {
      const pressed = isA3FlapPressed(pipe.index)
      if (wasPressed.current[pipe.index] && !pressed && !isA3Solved()) {
        playCircuitBuzz(volumeAt(A3_LAMP.x, A3_LAMP.z))
      }
      wasPressed.current[pipe.index] = pressed
    }
  })
  return null
}

export function PoolRoomA3() {
  return (
    <>
      <Structure />
      <Railing />
      {A3_PIPES.map((pipe) => (
        <group key={pipe.index}>
          <Pipe pipe={pipe} />
          <PipeEntrance pipe={pipe} />
          <Flap pipe={pipe} />
          <Branch pipe={pipe} />
        </group>
      ))}
      <CircuitLamp />
      <Generator />
      <GeneratorCable />
      <A3Logic />
    </>
  )
}

useGLTF.preload(LAMP_PATH)

// Debug salle A3 : un fantôme glisse dans l'autre tuyau en même temps que
// soi (le circuit se ferme en solo)
registerDebugKey(A3_GHOST_KEY, 'Salle A3 : fantôme dans l’autre tuyau (on/off)', () => {
  const on = toggleA3Ghost()
  console.log(`[debug] A3 : fantôme ${on ? 'activé' : 'désactivé'}`)
})
