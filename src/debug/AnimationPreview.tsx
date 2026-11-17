import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { MODEL_PATH, MODEL_ROTATION_Y, MODEL_SCALE, type AnimationName } from '../player/characterModelShared'
import { buildLedgeClimb } from '../player/climbLedgeMotion'
import { sampleScriptedPath, type ScriptedMoveOptions, type ScriptedPoint } from '../player/playerState'
import { LadderModel, buildLadderClimb, type PoolLadderDef } from '../scene/PoolLadder'
import { FLOOR_Y } from '../scene/dimensions'
import { BASIN_BOTTOM_Y } from '../scene/poolConfig'
import { BreakerLeverModel, buildLeverPull, leverAngleAt, LEVER_UP_ANGLE, LEVER_DOWN_ANGLE, type BreakerLeverDef } from '../gameplay/BreakerLever'
import { ButtonConsoleModel, buttonCapY, type ButtonConsoleDef } from '../gameplay/ButtonConsole'
import { buildButtonPress, buttonPressAt, PRESS_FULL, PRESS_CLIP_DURATION, type ButtonSpot } from '../gameplay/buttonPress'
import { ShelfButton, shelfButtonSpot, type ShelfButtonDef } from '../gameplay/ShelfButton'
import { BenchModel, buildSitDown, buildStandUp, type BenchDef } from '../gameplay/Bench'
import { SlideModel, buildSlideRide, type SlideDef } from '../gameplay/Slide'
import { CrateModel, buildCrateGrab, PUSH_SPEED, type PushCrateDef } from '../gameplay/PushCrate'
import {
  SWIM_WATERLINE,
  SWIM_SPEED,
  SWIM_ANIMATION_SPEED,
  CRAWL_SPEED,
  CRAWL_BACK_SPEED,
  CRAWL_ANIMATION_SPEED,
  CRAWL_BACK_ANIMATION_SPEED,
} from '../player/locomotionConfig'
import { HeldCameraMesh } from '../photo/HeldCamera'
import { isCameraHeld, placeHeldCamera } from '../photo/heldCameraPose'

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
  // Décalage (s) du temps de l'animation
  startAt?: number
  // Objets animés en même temps que le joueur (levier, caisse...) : appelé
  // pour chaque case, au temps t du trajet
  update?: (t: number, scene: THREE.Object3D) => void
  // Clip figé entre deux instants du trajet, à ce temps du clip
  freezeAt?: { from: number; to: number; time: number }
  // Directions des deux caméras (depuis le point regardé)
  views?: [THREE.Vector3, THREE.Vector3]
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

// Durée de chaque clip (lue dans le GLB au premier rendu), pour les
// planches « clip-<nom> » qui montrent un clip seul, sur place
const CLIP_DURATIONS: Record<string, number> = {}

function buildScenario(name: string): Scenario | null {
  if (name.startsWith('clip-')) {
    const clip = name.slice(5) as AnimationName
    // Réglages facultatifs dans l'adresse : &from=1&to=4 (morceau du clip),
    // &y=1.2&d=2 (hauteur regardée et distance des caméras)
    const params = new URLSearchParams(window.location.search)
    const num = (key: string, fallback: number) => (params.has(key) ? Number(params.get(key)) : fallback)
    const from = num('from', 0)
    const duration = num('to', CLIP_DURATIONS[clip] ?? 1) - from
    return {
      title: `Clip seul : ${clip}${from ? ` (depuis ${from} s)` : ''}`,
      points: [
        { x: 0, z: 0, feetY: FLOOR_Y, t: 0 },
        { x: 0, z: 0, feetY: FLOOR_Y, t: duration },
      ],
      duration,
      options: { animation: clip, facingYaw: Math.PI },
      once: true,
      startAt: from,
      props: () => <Box min={[-3, FLOOR_Y - 0.05, -3]} max={[3, FLOOR_Y, 3]} material={deckMaterial} />,
      focus: new THREE.Vector3(0, FLOOR_Y + num('y', 0.8), 0),
      distance: num('d', 4.2),
    }
  }
  const station = buildStationScenario(name)
  if (station) return station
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

// RELEVÉ (facultatif) : &trace=mixamorigRightHand,mixamorigHead donne la
// position de ces os (mètres, repère du joueur : x à sa droite, y depuis
// ses pieds, z devant lui) toutes les 0,1 s du trajet, dans
// window.__previewData ; le script de capture l'enregistre en JSON à côté
// de l'image. Sert à placer un objet sous la main (levier, bouton).
const traced = { done: false }
function traceBones(scenario: Scenario, group: THREE.Group) {
  const names = new URLSearchParams(window.location.search).get('trace')
  if (!names || traced.done) return
  const model = group.children[0]
  const mixer = group.userData.mixer as THREE.AnimationMixer | undefined
  const actions = group.userData.actions as Map<string, THREE.AnimationAction> | undefined
  if (!mixer || !actions) return
  traced.done = true
  const sample: ScriptedPoint = { x: 0, z: 0, feetY: 0 }
  const rows: Record<string, number | string>[] = []
  for (let t = 0; t <= scenario.duration + 1e-6; t += 0.1) {
    const segment = sampleScriptedPath(scenario.points, scenario.duration, t, sample)
    const options = { ...scenario.options, ...scenario.points[segment].segment }
    actions.forEach((action, name) => action.setEffectiveWeight(name === options.animation ? 1 : 0))
    const action = options.animation ? actions.get(options.animation) : undefined
    if (action) action.time = Math.min(t + (scenario.startAt ?? 0), action.getClip().duration - 1e-3)
    mixer.update(0)
    // Repère du joueur : pieds à l'origine, regard vers -Z (yaw 0)
    group.position.set(0, 0, 0)
    group.rotation.y = 0
    group.updateMatrixWorld(true)
    const row: Record<string, number | string> = { t: Number(t.toFixed(2)), animation: options.animation ?? '' }
    for (const name of names.split(',')) {
      const bone = model.getObjectByName(name)
      if (!bone) continue
      const p = bone.getWorldPosition(new THREE.Vector3())
      row[name] = `${p.x.toFixed(3)} ${p.y.toFixed(3)} ${(-p.z).toFixed(3)}`
    }
    rows.push(row)
  }
  ;(window as Window & { __previewData?: unknown }).__previewData = rows
}

// --- Stations de la salle de test des animations (AnimationTestRoom) :
// mêmes fonctions de trajet que le jeu
const F = FLOOR_Y
const here = (x: number, z: number, feetY = F): ScriptedPoint => ({ x, z, feetY })

function buildStationScenario(name: string): Scenario | null {
  if (name === 'lever' || name === 'lever-up') {
    const reverse = name === 'lever-up'
    const def: BreakerLeverDef = { id: 'p', x: 0, z: -1, normal: { x: 0, z: 1 }, floorY: F }
    const move = buildLeverPull(def, here(0.6, 0.2), reverse)
    return {
      title: `Levier de disjoncteur (pulllever${reverse ? ', à l’envers' : ''})`,
      ...move,
      options: {},
      once: true,
      props: () => <BreakerLeverModel def={def} angle={() => LEVER_UP_ANGLE} lit={() => false} />,
      update: (t, scene) => {
        const handle = scene.getObjectByName('lever-handle')
        const angle =
          t < move.animationStart ? (reverse ? LEVER_DOWN_ANGLE : LEVER_UP_ANGLE) : leverAngleAt(t - move.animationStart, reverse)
        if (handle) handle.rotation.z = THREE.MathUtils.degToRad(angle)
      },
      focus: new THREE.Vector3(0.1, F + 1.15, -0.6),
      distance: 1.9,
      views: [new THREE.Vector3(1, 0.1, 0), new THREE.Vector3(0.9, 0.5, 1)],
    }
  }
  if (name === 'button') {
    const def: ButtonConsoleDef = { id: 'p', x: 0, z: -0.5, yaw: 0, floorY: F }
    const move = buildButtonPress(def, here(0.6, 0.6))
    return {
      title: 'Pupitre à bouton (pushbutton)',
      ...move,
      options: {},
      once: true,
      props: () => <ButtonConsoleModel def={def} press={() => 0} lit={() => false} />,
      update: (t, scene) => {
        const cap = scene.getObjectByName('button-cap')
        if (cap) cap.position.y = buttonCapY(buttonPressAt(t - move.animationStart))
      },
      focus: new THREE.Vector3(0, F + 1.0, -0.2),
      distance: 2.0,
      views: [new THREE.Vector3(1, 0.2, 0), new THREE.Vector3(0.8, 0.6, 1)],
    }
  }
  if (name === 'shelf-button') {
    // Bouton sur tablette murale (cabine d'ascenseur), appui tenu 1 s puis
    // relâché
    const shelfDef: ShelfButtonDef = { x: 0, z: -0.9, normal: { x: 0, z: 1 }, floorY: F }
    const spot: ButtonSpot = shelfButtonSpot(shelfDef)
    const press = buildButtonPress(spot, here(0.5, 0.6), PRESS_FULL)
    const hold = 1
    const last = press.points[press.points.length - 1]
    const end = press.duration + hold + (PRESS_CLIP_DURATION - PRESS_FULL)
    const points: ScriptedPoint[] = [
      ...press.points.slice(0, -1),
      { ...last, segment: { animation: 'pushbutton', facingYaw: spot.yaw, animationTimeScale: 0 } },
      { ...last, t: press.duration + hold, segment: { animation: 'pushbutton', facingYaw: spot.yaw } },
      { ...last, t: end },
    ]
    return {
      title: 'Bouton sur tablette murale (cabine d’ascenseur)',
      points,
      duration: end,
      options: {},
      once: true,
      // Le clip figé : son temps est celui de l'arrivée du doigt
      freezeAt: { from: press.duration, to: press.duration + hold, time: PRESS_FULL },
      props: () => (
        <>
          <Box min={[-1.5, F, -1.2]} max={[1.5, F + 2.5, -0.9]} material={deckMaterial} />
          <ShelfButton def={shelfDef} isLit={() => false} />
        </>
      ),
      focus: new THREE.Vector3(0, F + 0.95, -0.55),
      distance: 2.1,
      views: [new THREE.Vector3(1, 0.25, 0), new THREE.Vector3(0.8, 0.7, 0.5)],
    }
  }
  if (name === 'sit') {
    const def: BenchDef = { id: 'p', x: 0, z: -0.3, yaw: Math.PI, floorY: F, length: 1.4 }
    const sit = buildSitDown(def, here(0.8, 1.2))
    const stand = buildStandUp(def)
    const hold = 1.5
    const last = sit.points[sit.points.length - 1]
    const points: ScriptedPoint[] = [
      ...sit.points.slice(0, -1),
      { ...last, segment: { animation: 'sitidle', facingYaw: def.yaw } },
      { ...stand.points[0], t: sit.duration + hold },
      { ...stand.points[1], t: sit.duration + hold + stand.duration },
    ]
    return {
      title: 'Banc : s’asseoir (sitidle), rester, se lever',
      points,
      duration: sit.duration + hold + stand.duration,
      options: {},
      once: false,
      props: () => <BenchModel def={def} />,
      focus: new THREE.Vector3(0, F + 0.7, 0),
      distance: 3.2,
    }
  }
  if (name === 'slide') {
    const def: SlideDef = { id: 'p', axis: 'z', direction: 1, startX: 0, startZ: -1.6, topY: F + 1.8, bottomY: F, length: 3.2, width: 0.8 }
    const move = buildSlideRide(def, here(0.4, -2.6, F + 1.8))
    return {
      title: 'Toboggan (sitdodge)',
      ...move,
      options: {},
      once: true,
      props: () => (
        <>
          <Box min={[-1.5, F, -3.5]} max={[1.5, F + 1.8, -1.6]} material={blockMaterial} />
          <SlideModel def={def} />
        </>
      ),
      focus: new THREE.Vector3(0, F + 1.0, -0.2),
      distance: 13,
      views: [new THREE.Vector3(1, 0.15, 0), new THREE.Vector3(0.8, 0.5, 0.6)],
    }
  }
  if (name === 'swim') {
    const surface = F - 0.25
    const feet = surface - SWIM_WATERLINE
    const tread = 3
    const swim = 4.5
    const points: ScriptedPoint[] = [
      { x: 0, z: 1, feetY: feet, t: 0, segment: { animation: 'treadwater', facingYaw: 0 } },
      { x: 0, z: 1, feetY: feet, t: tread, segment: { animation: 'swim', facingYaw: 0, animationTimeScale: SWIM_ANIMATION_SPEED } },
      { x: 0, z: 1 - SWIM_SPEED * swim, feetY: feet, t: tread + swim },
    ]
    return {
      title: `Nage : sur place (treadwater) puis avancer (swim) ; eau à ${SWIM_WATERLINE} m au-dessus des pieds`,
      points,
      duration: tread + swim,
      options: {},
      once: false,
      props: () => <Box min={[-3, surface - 0.005, -3]} max={[3, surface, 3]} material={waterMaterial} />,
      focus: new THREE.Vector3(0, surface + 0.1, -0.45),
      distance: 8,
      views: [new THREE.Vector3(1, 0.06, 0), new THREE.Vector3(0.6, 0.25, -1)],
    }
  }
  if (name === 'crawl') {
    const forward = 3
    const back = 3
    const z1 = 1.2 - CRAWL_SPEED * forward
    const points: ScriptedPoint[] = [
      { x: 0, z: 1.2, feetY: F, t: 0, segment: { animation: 'lowcrawl', facingYaw: 0, animationTimeScale: CRAWL_ANIMATION_SPEED } },
      { x: 0, z: z1, feetY: F, t: forward, segment: { animation: 'crawlback', facingYaw: 0, animationTimeScale: CRAWL_BACK_ANIMATION_SPEED } },
      { x: 0, z: z1 + CRAWL_BACK_SPEED * back, feetY: F, t: forward + back },
    ]
    return {
      title: 'Tunnel de 0,8 m : ramper (lowcrawl) puis reculer (crawlback)',
      points,
      duration: forward + back,
      options: {},
      once: false,
      props: () => (
        <>
          <Box min={[-3, F - 0.05, -3]} max={[3, F, 3]} material={deckMaterial} />
          <Box min={[-0.6, F + 0.8, -3]} max={[0.6, F + 0.83, 3]} material={waterMaterial} />
        </>
      ),
      focus: new THREE.Vector3(0, F + 0.4, 0.3),
      distance: 3.6,
    }
  }
  if (name === 'push') {
    const def: PushCrateDef = {
      id: 'p',
      x: 0,
      z: -1,
      halfX: 0.5,
      halfZ: 0.5,
      height: 1.2,
      floorY: F,
      area: { minX: -9, maxX: 9, minZ: -9, maxZ: 9 },
    }
    const grab = buildCrateGrab(def, def.x, def.z, here(0.5, 0.9))
    const pushTime = 3
    const stopTime = 1.2
    const t0 = grab.duration
    const spot = grab.points[grab.points.length - 1]
    const points: ScriptedPoint[] = [
      ...grab.points.slice(0, -1),
      { ...spot, segment: { animation: 'push', facingYaw: grab.facingYaw } },
      { ...spot, z: spot.z - PUSH_SPEED * pushTime, t: t0 + pushTime, segment: { animation: 'pushstop', facingYaw: grab.facingYaw } },
      { ...spot, z: spot.z - PUSH_SPEED * pushTime, t: t0 + pushTime + stopTime },
    ]
    return {
      title: 'Caisse : se placer, pousser (push), relâcher (pushstop)',
      points,
      duration: t0 + pushTime + stopTime,
      options: {},
      once: false,
      props: () => (
        <group name="crate">
          <CrateModel halfX={def.halfX} halfZ={def.halfZ} height={def.height} />
        </group>
      ),
      update: (t, scene) => {
        const crate = scene.getObjectByName('crate')
        if (crate) crate.position.set(def.x, F, def.z - PUSH_SPEED * Math.min(pushTime, Math.max(0, t - t0)))
      },
      focus: new THREE.Vector3(0, F + 0.8, -0.8),
      distance: 4.2,
    }
  }
  return null
}

// Caméras : de côté (+X) et de trois quarts face (côté de l'arrivée)
function cameraFor(row: number, scenario: Scenario, aspect: number) {
  const { focus, distance } = scenario
  const camera = new THREE.PerspectiveCamera(40, aspect, 0.05, 50)
  const direction = (scenario.views?.[row] ?? (row === 0 ? new THREE.Vector3(1, 0.15, 0) : new THREE.Vector3(0.6, 0.35, 1))).clone()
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
  // Appareil photo tenu (clips takephoto / putawaycamera), comme en jeu
  const heldCameraRef = useRef<THREE.Group>(null)
  const sample = useMemo<ScriptedPoint>(() => ({ x: 0, z: 0, feetY: 0 }), [])

  useEffect(() => {
    actions.forEach((action) => action.play())
    if (groupRef.current) Object.assign(groupRef.current.userData, { mixer, actions })
  }, [actions, mixer])

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    traceBones(scenario, group)
    const cellW = size.width / COLUMNS
    const cellH = size.height / ROWS
    gl.setScissorTest(true)
    for (let row = 0; row < ROWS; row++) {
      const camera = cameraFor(row, scenario, cellW / cellH)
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
          const freeze = scenario.freezeAt
          let raw = since * (options.animationTimeScale ?? 1) + (scenario.startAt ?? 0)
          if (freeze && t >= freeze.from) raw = freeze.time + Math.max(0, t - freeze.to)
          // Une fois : figé à la fin (ou au début s'il est joué à l'envers)
          action.time = scenario.once
            ? raw < 0
              ? Math.max(0, clip.duration + raw)
              : Math.min(raw, clip.duration - 1e-3)
            : ((raw % clip.duration) + clip.duration) % clip.duration
        }
        mixer.update(0)
        if (heldCameraRef.current) {
          placeHeldCamera(heldCameraRef.current, model, isCameraHeld(options.animation ?? null, action?.time ?? 0))
        }
        scenario.update?.(t, scene)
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
      <HeldCameraMesh ref={heldCameraRef} />
    </group>
  )
}

export function AnimationPreview() {
  const name = new URLSearchParams(window.location.search).get('animpreview') ?? ''
  return (
    <Suspense fallback={null}>
      <PreviewPage name={name} />
    </Suspense>
  )
}

function PreviewPage({ name }: { name: string }) {
  const { animations } = useGLTF(MODEL_PATH)
  animations.forEach((clip) => (CLIP_DURATIONS[clip.name] = clip.duration))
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
