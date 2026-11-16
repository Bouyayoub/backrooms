import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { RoomShell } from '../scene/RoomShell'
import { CeilingGrid } from '../scene/CeilingGrid'
import { FULLY_LIT_SINGLE_FLICKER } from '../scene/ceilingPresets'
import { POOL_THEME } from '../scene/roomThemes'
import { FLOOR_Y, POOL_ROOM_HEIGHT } from '../scene/dimensions'
import { ANIM_TEST_BOUNDS, type ZoneBounds } from '../scene/zoneConfig'
import { setGroundSurface, removeGroundSurface, type GroundSurface } from '../scene/ground'
import { setWaterVolume, removeWaterVolume } from '../scene/water'
import { setCollider, removeCollider, setOverheadCollider, removeOverheadCollider } from '../scene/colliders'
import { useWaterMaterial } from '../scene/waterMaterial'
import { PoolLadder, type PoolLadderDef } from '../scene/PoolLadder'
import { MODEL_PATH, MODEL_ROTATION_Y, MODEL_SCALE, type AnimationName } from '../player/characterModelShared'
import { playerPosition } from '../player/playerState'
import { BreakerLever, type BreakerLeverDef } from '../gameplay/BreakerLever'
import { ButtonConsole, type ButtonConsoleDef } from '../gameplay/ButtonConsole'
import { PushCrate, type PushCrateDef } from '../gameplay/PushCrate'
import { Bench, type BenchDef } from '../gameplay/Bench'
import { Slide, type SlideDef } from '../gameplay/Slide'

// OUTIL DE DÉVELOPPEMENT : salle de test des animations Mixamo du
// 2026-11-15, une station par animation. Départ direct : ?start=anims
// (au milieu, regard vers le mur sud). Monté en dev uniquement.
//
//  - Bassin profond (nord-ouest) : nager (swim / treadwater), sortir par
//    l'échelle (E) ou en se hissant sur le bord (saut face au bord).
//  - Plateformes de 1,8 m et 3,2 m (sud-ouest) : sauter ou se laisser
//    tomber → « land » / « hardland ». Toboggan depuis la plateforme de
//    1,8 m (E en haut) → « sitdodge ».
//  - Mur sud : levier de disjoncteur (pulllever), pupitre à bouton
//    (pushbutton), banc (sitidle).
//  - Tunnel bas (sud-est, 0,8 m) : s'accroupir devant l'entrée → ramper
//    (lowcrawl) ; reculer → crawlback. Son dessus est transparent pour voir
//    le personnage.
//  - Caisse (est) : E puis Z pour pousser (push), relâcher (pushstop), S ou
//    E pour lâcher.
//  - Mur nord : un mannequin par nouvelle animation, en boucle.

const B = ANIM_TEST_BOUNDS
const F = FLOOR_Y
// Coordonnées locales (u le long de X depuis minX, v le long de Z depuis minZ)
const X = (u: number) => B.minX + u
const Z = (v: number) => B.minZ + v
const rect = (u0: number, u1: number, v0: number, v1: number): ZoneBounds => ({
  minX: X(u0),
  maxX: X(u1),
  minZ: Z(v0),
  maxZ: Z(v1),
})

// --- Bassin profond
const POOL = rect(1, 9, 11, 19)
const POOL_DEPTH = 2.6
const POOL_WATER_Y = F - 0.25
export const ANIM_TEST_FLOOR_HOLES: ZoneBounds[] = import.meta.env.DEV ? [POOL] : []
const LADDER: PoolLadderDef = {
  id: 'anim-test-ladder',
  x: X(5),
  z: POOL.minZ,
  outward: { x: 0, z: 1 },
  topY: F,
  bottomY: F - POOL_DEPTH,
  waterY: POOL_WATER_Y,
}

// --- Plateformes et escaliers (rampes : voir GroundSurface.ramp)
const LOW = 1.8
const HIGH = 3.2
const BLOCKS = [
  { id: 'low', bounds: rect(1, 5, 0, 4), height: LOW },
  { id: 'high', bounds: rect(5, 8, 0, 4), height: HIGH },
]
type Stairs = { id: string; bounds: ZoneBounds; axis: 'x' | 'z'; y: number; toY: number; steps: number }
const STAIRS: Stairs[] = [
  // Du sol à la plateforme basse, en montant vers -Z
  { id: 'to-low', bounds: rect(1, 2.4, 4, 8), axis: 'z', y: F + LOW, toY: F, steps: 9 },
  // Sur la plateforme basse, vers la haute (+X)
  { id: 'to-high', bounds: rect(3, 5, 0, 1.4), axis: 'x', y: F + LOW, toY: F + HIGH, steps: 5 },
]
const SLIDE: SlideDef = {
  id: 'anim-test-slide',
  axis: 'z',
  direction: 1,
  startX: X(3.7),
  startZ: Z(4),
  topY: F + LOW,
  bottomY: F,
  length: 3.2,
  width: 0.8,
}

// --- Stations du mur sud
const LEVER: BreakerLeverDef = { id: 'anim-test-lever', x: X(11.5), z: Z(0), normal: { x: 0, z: 1 }, floorY: F }
const BUTTON: ButtonConsoleDef = { id: 'anim-test-button', x: X(14.5), z: Z(1.2), yaw: 0, floorY: F }
const BENCH: BenchDef = { id: 'anim-test-bench', x: X(17.5), z: Z(0.35), yaw: Math.PI, floorY: F, length: 1.4 }

// --- Tunnel bas (le long de X)
const TUNNEL = { minU: 19.5, maxU: 26.5, v0: 1, v1: 2.2, height: 0.8 }
const TUNNEL_WALL = 0.08

// --- Caisse
const CRATE: PushCrateDef = {
  id: 'anim-test-crate',
  x: X(20),
  z: Z(8),
  halfX: 0.5,
  halfZ: 0.5,
  height: 1.2,
  floorY: F,
  area: rect(11, 27.5, 4, 14),
}

// --- Mannequins (mur nord)
const GALLERY: AnimationName[] = [
  'swim',
  'treadwater',
  'land',
  'hardland',
  'pulllever',
  'pushbutton',
  'push',
  'pushstop',
  'sitidle',
  'sitdodge',
  'lowcrawl',
  'crawlback',
]
const GALLERY_V = 18.6
const GALLERY_U0 = 11
const GALLERY_STEP = 1.45
// Les mannequins ne s'animent que si le joueur est à moins de ça
const GALLERY_ACTIVE_DISTANCE = 16

const blockMaterial = new THREE.MeshLambertMaterial({ color: '#8fc3cf' })
const stairsMaterial = new THREE.MeshLambertMaterial({ color: '#c9a76a' })
const poolMaterial = new THREE.MeshLambertMaterial({ color: '#4f9fb4', side: THREE.DoubleSide })
const tunnelMaterial = new THREE.MeshLambertMaterial({ color: '#6f757a' })
const tunnelTopMaterial = new THREE.MeshLambertMaterial({ color: '#6f757a', transparent: true, opacity: 0.25, depthWrite: false })

function Box({ bounds, bottom, top, material }: { bounds: ZoneBounds; bottom: number; top: number; material: THREE.Material }) {
  return (
    <mesh
      position={[(bounds.minX + bounds.maxX) / 2, (bottom + top) / 2, (bounds.minZ + bounds.maxZ) / 2]}
      material={material}
    >
      <boxGeometry args={[bounds.maxX - bounds.minX, top - bottom, bounds.maxZ - bounds.minZ]} />
    </mesh>
  )
}

function StairSteps({ stairs }: { stairs: Stairs }) {
  const { bounds, axis, y, toY, steps } = stairs
  const span = axis === 'x' ? bounds.maxX - bounds.minX : bounds.maxZ - bounds.minZ
  const start = axis === 'x' ? bounds.minX : bounds.minZ
  return (
    <>
      {Array.from({ length: steps }, (_, i) => {
        const a = start + (span * i) / steps
        const b = start + (span * (i + 1)) / steps
        const top = Math.max(y + ((toY - y) * i) / steps, y + ((toY - y) * (i + 1)) / steps)
        const stepBounds = axis === 'x' ? { ...bounds, minX: a, maxX: b } : { ...bounds, minZ: a, maxZ: b }
        return <Box key={i} bounds={stepBounds} bottom={F} top={top} material={stairsMaterial} />
      })}
    </>
  )
}

// Panneau d'explication (texte dessiné sur une texture)
function Label({ text, position, rotationY = 0, width = 1.6 }: { text: string; position: [number, number, number]; rotationY?: number; width?: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#101418'
    ctx.fillRect(0, 0, 512, 128)
    ctx.fillStyle = '#f2f2f2'
    const lines = text.split('\n')
    // Police réduite si une ligne déborde
    let size = 34
    ctx.font = `bold ${size}px sans-serif`
    while (size > 14 && Math.max(...lines.map((l) => ctx.measureText(l).width)) > 490) {
      size -= 2
      ctx.font = `bold ${size}px sans-serif`
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    lines.forEach((line, i) => ctx.fillText(line, 256, 64 + (i - (lines.length - 1) / 2) * size * 1.2))
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [text])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={position} rotation={[0, rotationY, 0]}>
      <planeGeometry args={[width, width / 4]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function DeepPool() {
  const width = POOL.maxX - POOL.minX
  const length = POOL.maxZ - POOL.minZ
  const center = useMemo(() => ({ x: (POOL.minX + POOL.maxX) / 2, z: (POOL.minZ + POOL.maxZ) / 2 }), [])
  const water = useWaterMaterial(width, length, center)
  useEffect(() => {
    setGroundSurface('anim-test-pool', { bounds: POOL, y: F - POOL_DEPTH })
    setWaterVolume('anim-test-pool', POOL, POOL_WATER_Y)
    return () => {
      removeGroundSurface('anim-test-pool')
      removeWaterVolume('anim-test-pool')
    }
  }, [])
  const bottom = F - POOL_DEPTH
  return (
    <>
      {/* Fond et parois (une boîte ouverte, vue de l'intérieur) */}
      <mesh position={[center.x, bottom, center.z]} rotation={[-Math.PI / 2, 0, 0]} material={poolMaterial}>
        <planeGeometry args={[width, length]} />
      </mesh>
      {[
        { p: [center.x, POOL.minZ] as const, r: 0, l: width },
        { p: [center.x, POOL.maxZ] as const, r: Math.PI, l: width },
        { p: [POOL.minX, center.z] as const, r: Math.PI / 2, l: length },
        { p: [POOL.maxX, center.z] as const, r: -Math.PI / 2, l: length },
      ].map(({ p, r, l }, i) => (
        <mesh key={i} position={[p[0], bottom + POOL_DEPTH / 2, p[1]]} rotation={[0, r, 0]} material={poolMaterial}>
          <planeGeometry args={[l, POOL_DEPTH]} />
        </mesh>
      ))}
      <mesh position={[center.x, POOL_WATER_Y, center.z]} rotation={[-Math.PI / 2, 0, 0]} material={water} renderOrder={2}>
        <planeGeometry args={[width, length, Math.ceil(width / 0.3), Math.ceil(length / 0.3)]} />
      </mesh>
      <PoolLadder def={LADDER} />
    </>
  )
}

function CrawlTunnel() {
  const bounds = rect(TUNNEL.minU, TUNNEL.maxU, TUNNEL.v0, TUNNEL.v1)
  useEffect(() => {
    // Plafond bas, et parois latérales : obstacles que la caméra traverse
    // (sinon elle se collerait à la tête, et on ne verrait pas l'animation)
    setOverheadCollider('anim-test-tunnel', { ...bounds, minY: F + TUNNEL.height, blocksCamera: false })
    setCollider('anim-test-tunnel-a', { ...bounds, maxZ: bounds.minZ + TUNNEL_WALL, topY: F + TUNNEL.height, blocksCamera: false })
    setCollider('anim-test-tunnel-b', { ...bounds, minZ: bounds.maxZ - TUNNEL_WALL, topY: F + TUNNEL.height, blocksCamera: false })
    return () => {
      removeOverheadCollider('anim-test-tunnel')
      removeCollider('anim-test-tunnel-a')
      removeCollider('anim-test-tunnel-b')
    }
  }, [])
  return (
    <>
      <Box bounds={{ ...bounds, maxZ: bounds.minZ + TUNNEL_WALL }} bottom={F} top={F + TUNNEL.height} material={tunnelMaterial} />
      <Box bounds={{ ...bounds, minZ: bounds.maxZ - TUNNEL_WALL }} bottom={F} top={F + TUNNEL.height} material={tunnelMaterial} />
      <Box bounds={bounds} bottom={F + TUNNEL.height} top={F + TUNNEL.height + 0.06} material={tunnelTopMaterial} />
    </>
  )
}

// Un mannequin qui joue une animation en boucle
function Mannequin({ animation, x, z }: { animation: AnimationName; x: number; z: number }) {
  const { scene, animations } = useGLTF(MODEL_PATH)
  const model = useMemo(() => cloneSkinned(scene), [scene])
  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model])
  useEffect(() => {
    const clip = animations.find((c) => c.name === animation)
    if (clip) mixer.clipAction(clip).play()
    return () => {
      mixer.stopAllAction()
    }
  }, [animations, animation, mixer])
  useFrame((_, delta) => {
    if (Math.hypot(playerPosition.x - x, playerPosition.z - z) < GALLERY_ACTIVE_DISTANCE) mixer.update(delta)
  })
  return (
    <group position={[x, F, z]}>
      <primitive object={model} scale={MODEL_SCALE} rotation={[0, MODEL_ROTATION_Y, 0]} />
    </group>
  )
}

export function AnimationTestRoom() {
  useEffect(() => {
    const entries: [string, GroundSurface][] = [
      ...BLOCKS.map((b): [string, GroundSurface] => [`anim-test-${b.id}`, { bounds: b.bounds, y: F + b.height }]),
      ...STAIRS.map((s): [string, GroundSurface] => [
        `anim-test-${s.id}`,
        { bounds: s.bounds, y: s.y, ramp: { axis: s.axis, toY: s.toY } },
      ]),
    ]
    entries.forEach(([id, surface]) => setGroundSurface(id, surface))
    return () => entries.forEach(([id]) => removeGroundSurface(id))
  }, [])

  return (
    <>
      <RoomShell id="anim-test" bounds={B} theme={POOL_THEME} height={POOL_ROOM_HEIGHT} floorHoles={ANIM_TEST_FLOOR_HOLES} />
      <CeilingGrid preset={FULLY_LIT_SINGLE_FLICKER} bounds={B} skin={POOL_THEME.ceiling} height={POOL_ROOM_HEIGHT} />

      <DeepPool />
      <Label text={'NAGE (swim / treadwater)\nsortir : échelle (E) ou saut face au bord'} position={[X(5), F + 2.6, B.maxZ - 0.02]} rotationY={Math.PI} width={2.6} />

      {BLOCKS.map((b) => (
        <Box key={b.id} bounds={b.bounds} bottom={F} top={F + b.height} material={blockMaterial} />
      ))}
      {STAIRS.map((s) => (
        <StairSteps key={s.id} stairs={s} />
      ))}
      <Label text={'CHUTES : 1,8 m → land\n3,2 m → hardland'} position={[X(6.5), F + HIGH + 1.2, Z(0.02)]} width={2.2} />
      <Slide def={SLIDE} />
      <Label text={'TOBOGGAN (sitdodge)\nE en haut'} position={[X(3.7), F + LOW + 1.4, Z(0.02)]} width={1.8} />

      <BreakerLever def={LEVER} />
      <Label text={'LEVIER (pulllever)\nE : abaisser / relever'} position={[X(11.5), F + 2.1, Z(0.02)]} />
      <ButtonConsole def={BUTTON} />
      <Label text={'BOUTON (pushbutton)'} position={[X(14.5), F + 2.1, Z(0.02)]} />
      <Bench def={BENCH} />
      <Label text={'BANC (sitidle)\nE / déplacement : se lever'} position={[X(17.5), F + 2.1, Z(0.02)]} />

      <CrawlTunnel />
      <Label text={'TUNNEL 0,8 m (lowcrawl)\naccroupi devant l’entrée ; reculer : crawlback'} position={[X(23), F + 2.1, Z(0.02)]} width={2.6} />

      <PushCrate def={CRATE} />
      <Label text={'CAISSE : E puis Z (push)\nrelâcher : pushstop ; S : lâcher'} position={[B.maxX - 0.02, F + 2.1, Z(8)]} rotationY={-Math.PI / 2} width={2.6} />

      {GALLERY.map((name, i) => (
        <group key={name}>
          <Mannequin animation={name} x={X(GALLERY_U0 + i * GALLERY_STEP)} z={Z(GALLERY_V)} />
          <Label text={name} position={[X(GALLERY_U0 + i * GALLERY_STEP), F + 2.3, Z(19.95)]} rotationY={Math.PI} width={1.2} />
        </group>
      ))}
    </>
  )
}
