import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { MODEL_PATH, MODEL_ROTATION_Y, MODEL_SCALE } from '../player/characterModelShared'
import { buildLedgeClimb } from '../player/climbLedgeMotion'
import { sampleScriptedPath, type ScriptedMoveOptions, type ScriptedPoint } from '../player/playerState'
import { LadderModel, buildLadderClimb, type PoolLadderDef } from '../scene/PoolLadder'
import { FLOOR_Y } from '../scene/dimensions'
import { BASIN_BOTTOM_Y } from '../scene/poolConfig'

// OUTIL DE DÉVELOPPEMENT : planche d'aperçu d'une animation dans sa
// situation de jeu, pour la vérifier sans jouer.
//
//   http://localhost:5173/?animpreview=ledge        (se hisser sur un bloc de 1,4 m)
//   http://localhost:5173/?animpreview=ladder-up    (monter l'échelle)
//   http://localhost:5173/?animpreview=ladder-down  (descendre l'échelle)
//
// Le personnage suit EXACTEMENT le trajet du jeu (mêmes fonctions que
// PlayerController / PoolLadder), à COLUMNS instants régulièrement espacés,
// vus de côté (ligne 1) et de trois quarts face (ligne 2). Une seule image
// suffit donc pour tout voir : capturée par Chrome sans affichage
// (tools/capture-animpreview.mjs), puis analysée.

const COLUMNS = 8
const ROWS = 2
const BACKGROUND = '#d9dde0'

type Scenario = {
  title: string
  points: ScriptedPoint[]
  duration: number
  options: ScriptedMoveOptions
  // Clip joué une fois (figé à la fin) ou en boucle
  once: boolean
  props: () => React.ReactElement
  // Point regardé par les caméras, et distance
  focus: THREE.Vector3
  distance: number
}

const blockMaterial = new THREE.MeshLambertMaterial({ color: '#8fc3cf' })
const deckMaterial = new THREE.MeshLambertMaterial({ color: '#e9e4d6' })
const waterMaterial = new THREE.MeshBasicMaterial({ color: '#3fa7b5', transparent: true, opacity: 0.25, depthWrite: false })

function Box({ min, max, material }: { min: [number, number, number]; max: [number, number, number]; material: THREE.Material }) {
  const size = max.map((v, i) => v - min[i]) as [number, number, number]
  const center = max.map((v, i) => (v + min[i]) / 2) as [number, number, number]
  return (
    <mesh position={center} material={material}>
      <boxGeometry args={size} />
    </mesh>
  )
}

const LEDGE_HEIGHT = 1.4
const LEDGE_EDGE = 0.35
const LADDER: PoolLadderDef = {
  id: 'preview-ladder',
  x: 0,
  z: 0,
  outward: { x: 0, z: 1 },
  topY: FLOOR_Y,
  bottomY: BASIN_BOTTOM_Y,
}

function buildScenario(name: string): Scenario | null {
  if (name === 'ledge') {
    // Joueur en (0, 0) regardant -Z, bloc juste devant
    const top = FLOOR_Y + LEDGE_HEIGHT
    const climb = buildLedgeClimb(0, 0, 0, FLOOR_Y, LEDGE_EDGE, top)
    return {
      title: `Se hisser (climbledge) : bloc de ${LEDGE_HEIGHT} m, bord à ${LEDGE_EDGE} m`,
      ...climb,
      once: true,
      props: () => (
        <>
          <Box min={[-3, FLOOR_Y - 0.05, -0.2]} max={[3, FLOOR_Y, 3]} material={deckMaterial} />
          <Box min={[-1.2, FLOOR_Y, -3]} max={[1.2, top, -LEDGE_EDGE]} material={blockMaterial} />
        </>
      ),
      focus: new THREE.Vector3(0, FLOOR_Y + 1.2, -0.4),
      distance: 4.2,
    }
  }
  if (name === 'ladder-up' || name === 'ladder-down') {
    const fromTop = name === 'ladder-down'
    // Bord du bassin en z = 0, l'eau côté +Z
    // Départ de côté et un peu loin : on voit la phase d'approche
    const here = fromTop
      ? { x: 0.7, z: -1.3, feetY: LADDER.topY }
      : { x: 0.6, z: 1.0, feetY: LADDER.bottomY }
    const climb = buildLadderClimb(LADDER, here, fromTop)
    return {
      title: `Échelle (climbladder) : ${fromTop ? 'descente' : 'montée'}`,
      ...climb,
      once: false,
      props: () => (
        <>
          <Box min={[-3, LADDER.bottomY - 0.3, -3]} max={[3, LADDER.topY, 0]} material={deckMaterial} />
          <Box min={[-3, LADDER.bottomY - 0.05, 0]} max={[3, LADDER.bottomY, 3]} material={deckMaterial} />
          <Box min={[-3, LADDER.bottomY, 0]} max={[3, LADDER.topY - 0.25, 3]} material={waterMaterial} />
          <LadderModel def={LADDER} />
        </>
      ),
      focus: new THREE.Vector3(0, FLOOR_Y - 0.6, 0.1),
      distance: 5.6,
    }
  }
  return null
}

// Caméras : de côté (+X) et de trois quarts face (côté de l'arrivée)
function cameraFor(row: number, focus: THREE.Vector3, distance: number, aspect: number) {
  const camera = new THREE.PerspectiveCamera(40, aspect, 0.05, 50)
  const direction = row === 0 ? new THREE.Vector3(1, 0.15, 0) : new THREE.Vector3(0.6, 0.35, 1)
  camera.position.copy(focus).add(direction.normalize().multiplyScalar(distance))
  camera.lookAt(focus)
  return camera
}

function PreviewSheet({ scenario }: { scenario: Scenario }) {
  const { gl, scene, size } = useThree()
  const { scene: source, animations } = useGLTF(MODEL_PATH)
  const model = useMemo(() => cloneSkinned(source), [source])
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model])
  // Une action par clip ; à chaque case, seule celle du tronçon en cours pèse
  const actions = useMemo(() => new Map(animations.map((clip) => [clip.name, mixer.clipAction(clip)])), [animations, mixer])
  const groupRef = useRef<THREE.Group>(null)
  const sample = useMemo<ScriptedPoint>(() => ({ x: 0, z: 0, feetY: 0 }), [])

  useEffect(() => {
    actions.forEach((action) => action.play())
  }, [actions])

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const cellW = size.width / COLUMNS
    const cellH = size.height / ROWS
    gl.setScissorTest(true)
    for (let row = 0; row < ROWS; row++) {
      const camera = cameraFor(row, scenario.focus, scenario.distance, cellW / cellH)
      for (let col = 0; col < COLUMNS; col++) {
        const t = (scenario.duration * col) / (COLUMNS - 1)
        const segment = sampleScriptedPath(scenario.points, scenario.duration, t, sample)
        const options = { ...scenario.options, ...scenario.points[segment].segment }
        group.position.set(sample.x, sample.feetY, sample.z)
        group.rotation.y = options.facingYaw ?? 0
        // Comme en jeu : l'animation repart de zéro quand elle change, donc
        // son temps compte depuis le premier tronçon de la même animation
        let first = segment
        while (first > 0 && ({ ...scenario.options, ...scenario.points[first - 1].segment }.animation === options.animation)) first--
        const since = t - (scenario.points[first].t ?? 0)
        actions.forEach((action, name) => action.setEffectiveWeight(name === options.animation ? 1 : 0))
        const action = options.animation ? actions.get(options.animation) : undefined
        const clip = action?.getClip()
        if (action && clip) {
          const raw = since * (options.animationTimeScale ?? 1)
          action.time = scenario.once
            ? Math.min(raw, clip.duration - 1e-3)
            : ((raw % clip.duration) + clip.duration) % clip.duration
        }
        mixer.update(0)
        // Ligne 1 en haut de l'image (le repère WebGL part du bas)
        const y = size.height - (row + 1) * cellH
        gl.setViewport(col * cellW, y, cellW, cellH)
        gl.setScissor(col * cellW + 1, y + 1, cellW - 2, cellH - 2)
        gl.render(scene, camera)
      }
    }
    gl.setScissorTest(false)
    // Planche rendue : le script de capture peut prendre l'image
    ;(window as Window & { __previewReady?: boolean }).__previewReady = true
  }, 1)

  return (
    <group ref={groupRef}>
      <primitive object={model} scale={MODEL_SCALE} rotation={[0, MODEL_ROTATION_Y, 0]} />
    </group>
  )
}

export function AnimationPreview() {
  const name = new URLSearchParams(window.location.search).get('animpreview') ?? ''
  const scenario = useMemo(() => buildScenario(name), [name])
  if (!scenario) {
    return <p style={{ padding: 16 }}>Aperçu inconnu « {name} » : ledge, ladder-up, ladder-down</p>
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: BACKGROUND }}>
      <Canvas gl={{ preserveDrawingBuffer: true }} style={{ position: 'absolute', inset: 0 }}>
        <color attach="background" args={[BACKGROUND]} />
        <ambientLight intensity={1.2} />
        <directionalLight position={[3, 6, 4]} intensity={2.2} />
        <gridHelper args={[6, 6, '#7a8086', '#aab0b5']} position={[0, FLOOR_Y + 0.002, 0]} />
        <Suspense fallback={null}>
          {scenario.props()}
          <PreviewSheet scenario={scenario} />
        </Suspense>
      </Canvas>
      {/* Légendes : titre, instants des colonnes, angles des lignes */}
      <div style={{ position: 'absolute', top: 4, left: 8, font: 'bold 14px sans-serif', color: '#222' }}>
        {scenario.title} — durée {scenario.duration.toFixed(2)} s — ligne 1 : de côté, ligne 2 : trois quarts face
      </div>
      {Array.from({ length: COLUMNS }, (_, col) => (
        <div
          key={col}
          style={{
            position: 'absolute',
            bottom: 4,
            left: `${(100 * col) / COLUMNS}%`,
            width: `${100 / COLUMNS}%`,
            textAlign: 'center',
            font: '13px sans-serif',
            color: '#222',
          }}
        >
          t = {((scenario.duration * col) / (COLUMNS - 1)).toFixed(2)} s
        </div>
      ))}
    </div>
  )
}
