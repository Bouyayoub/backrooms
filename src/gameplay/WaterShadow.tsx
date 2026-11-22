import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { shadowLocalRole, type WaterShadow } from './shadowState'
import { WATER_SHADOWS } from './waterShadows'
import { setShadowRumble, playShadowWake, playShadowGrab } from '../audio/soundManager'
import { getEyeHeight, playerPosition, requestScriptedMove } from '../player/playerState'
import { getLookState } from '../input/lookInput'
import { triggerDeath, isPlayerDead, getDeathPhase, getJumpscare } from '../death/deathState'
import { groundHeightAt } from '../scene/ground'
import { spawnWaterRipple } from '../scene/WaterRipples'
import { waterSurfaceAt } from '../scene/water'

// L'OMBRE AQUATIQUE, dessin et mise en scène (comportement : shadowState).
// Une silhouette d'ombre seulement, pas de modèle : une masse noire, presque ronde, de
// forme inconnue (bord déchiqueté, courtes excroissances), marbrée,
// au cœur plus noir que les bords, posée à fleur d'eau, avec une seconde
// couche plus floue qui la suit en retard (épaisseur). Elle pulse en
// nageant ; son sillage trouble la surface. Coût : deux plans
// transparents par bassin, aucune lumière.
//
// Sa prise (le joueur tué, chez lui) : elle se rue sur lui, il bascule en
// vue à la première personne et regarde l'Ombre, puis il est tiré au fond
// (déplacement scripté, caché à l'autre joueur au bout de 0,3 s) : la
// caméra passe sous l'eau en regardant la surface s'éloigner, et
// DrownOverlay fait le reste (eau, écran fendu, sang, noir).
// L'autre joueur voit seulement le personnage plonger d'un coup dans une
// grosse éclaboussure, puis disparaître.

// Taille du plan (m), carré : la masse, presque ronde, y fait ~1,2 m de
// diamètre (le reste du plan sert aux bords déchiquetés)
const SHADOW_WIDTH = 1.9
const SHADOW_LENGTH = 1.9
// Opacité maximale de la masse, et de la couche profonde (épaisseur)
const SHADOW_OPACITY = 0.97
const DEEP_OPACITY = 0.6
// La couche profonde est plus grande et suit avec un temps de retard : la
// forme paraît épaisse, avec du volume sous la surface
const DEEP_SCALE = 1.3
const DEEP_FOLLOW = 3.5
// Juste au-dessus de la surface, dessinée après l'eau (renderOrder 2) et
// avant les ronds (3) : sinon l'eau, à demi opaque, la recouvre. La couche
// profonde (2,4) passe avant la masse (2,5)
const SURFACE_OFFSET = 0.012

// Prise : instants (s depuis le début de l'attaque) — la ruée dure
// LUNGE_TIME (voir shadowState) ; le joueur tué bascule à la première
// personne juste avant d'être tiré
const LOCK_BEFORE_GRAB = 0.1
// Écran noir 1,6 s après le début de la noyade (voir DrownOverlay)
const DROWN_REVEAL_AT = 1.6
// Pendant qu'on coule : hauteur des yeux imposée (couché, traîné au fond)
const DRAG_EYE_HEIGHT = 0.35

// --- Forme : une masse inconnue, calculée pixel par pixel une fois pour
// tout le jeu (bruit de valeur sur plusieurs octaves) :
// - presque ronde : contour à peine bosselé, bord déchiqueté, de courtes
//   excroissances tout autour ;
// - opacité légèrement marbrée à l'intérieur (pas un aplat lisse) ;
// - couleur : cœur d'un noir profond, bords à peine moins sombres, veines
//   discrètes : on lit une épaisseur, plus dense au centre.
const TEXTURE_SIZE = 256

function hash(x: number, y: number) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return h - Math.floor(h)
}
function valueNoise(x: number, y: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = hash(ix, iy)
  const b = hash(ix + 1, iy)
  const c = hash(ix, iy + 1)
  const d = hash(ix + 1, iy + 1)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}
function fbm(x: number, y: number) {
  let sum = 0
  let amplitude = 0.5
  for (let i = 0; i < 4; i++) {
    sum += amplitude * valueNoise(x, y)
    x *= 2.03
    y *= 2.03
    amplitude *= 0.5
  }
  return sum
}
const smooth = THREE.MathUtils.smoothstep

// Excroissances du bord : direction (0 = vers l'arrière), longueur ajoutée
// au rayon, largeur angulaire. Courtes et réparties tout autour : la forme
// reste ronde
const TENDRILS = [
  { angle: -0.3, length: 0.09, width: 0.22 },
  { angle: 0.5, length: 0.07, width: 0.2 },
  { angle: 1.3, length: 0.06, width: 0.25 },
  { angle: 2.1, length: 0.08, width: 0.2 },
  { angle: 2.9, length: 0.05, width: 0.25 },
  { angle: -1.1, length: 0.07, width: 0.22 },
  { angle: -1.9, length: 0.08, width: 0.2 },
  { angle: -2.6, length: 0.06, width: 0.24 },
]

type ShadowTextures = { alpha: THREE.CanvasTexture; color: THREE.CanvasTexture; deepAlpha: THREE.CanvasTexture }
let sharedTextures: ShadowTextures | null = null

function buildShadowTextures(): ShadowTextures {
  if (sharedTextures) return sharedTextures
  const size = TEXTURE_SIZE
  const alphaCanvas = document.createElement('canvas')
  const colorCanvas = document.createElement('canvas')
  alphaCanvas.width = alphaCanvas.height = colorCanvas.width = colorCanvas.height = size
  const alphaData = new ImageData(size, size)
  const colorData = new ImageData(size, size)
  const rim = new THREE.Color('#060d0d')
  const core = new THREE.Color('#000000')
  const vein = new THREE.Color('#0c1817')
  const color = new THREE.Color()
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      // u vers la droite, v vers l'arrière (bas du canvas), de -1 à 1
      const u = (px / size) * 2 - 1
      const v = (py / size) * 2 - 1
      const r = Math.hypot(u, v)
      const angle = Math.atan2(u, v)
      // Contour : un cercle à peine bosselé, excroissances, puis bord
      // déchiqueté
      let edge = 0.6 + 0.14 * (fbm(Math.cos(angle) * 1.1 + 4, Math.sin(angle) * 1.1 + 4) - 0.5)
      for (const t of TENDRILS) {
        // Filament courbe (sa direction tourne en s'éloignant), large à la
        // base et effilé au bout
        const bent = t.angle + 0.3 * Math.sin(r * 4.5 + t.angle * 3)
        let d = Math.abs(angle - bent)
        d = Math.min(d, Math.PI * 2 - d)
        const width = t.width * Math.max(0.3, 1.6 - r * 1.4)
        const k = Math.max(0, 1 - d / width)
        edge += t.length * Math.sqrt(k) * (0.7 + 0.6 * valueNoise(r * 6 + t.angle * 10, t.angle))
      }
      edge += 0.07 * (fbm(u * 9 + 11, v * 9 + 3) - 0.5)
      const inside = edge - r
      // Opacité : nulle dehors, montée courte au bord, marbrée et piquetée
      // dedans
      const mottle = fbm(u * 5 + 7, v * 5 + 2)
      const speckle = fbm(u * 16 + 1, v * 16 + 9)
      let alpha = smooth(inside, 0, 0.05) * (0.9 + 0.1 * mottle)
      alpha *= 1 - 0.12 * smooth(speckle, 0.6, 0.72)
      // Couleur : du bord (plus clair) au cœur (noir), avec des veines
      const depth = smooth(inside, 0, 0.22)
      color.copy(rim).lerp(core, depth * (0.85 + 0.15 * mottle))
      const veinAmount = 1 - smooth(Math.abs(fbm(u * 4 + 20, v * 4 + 5) - 0.5), 0, 0.035)
      color.lerp(vein, veinAmount * 0.4 * (1 - depth * 0.7))
      const i = (py * size + px) * 4
      const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
      alphaData.data[i] = a
      alphaData.data[i + 1] = a
      alphaData.data[i + 2] = a
      alphaData.data[i + 3] = 255
      colorData.data[i] = Math.round(color.r * 255)
      colorData.data[i + 1] = Math.round(color.g * 255)
      colorData.data[i + 2] = Math.round(color.b * 255)
      colorData.data[i + 3] = 255
    }
  }
  alphaCanvas.getContext('2d')!.putImageData(alphaData, 0, 0)
  colorCanvas.getContext('2d')!.putImageData(colorData, 0, 0)
  // Couche profonde : la même masse, très floue
  const deepCanvas = document.createElement('canvas')
  deepCanvas.width = deepCanvas.height = size
  const deep = deepCanvas.getContext('2d')!
  deep.fillStyle = '#000'
  deep.fillRect(0, 0, size, size)
  deep.filter = 'blur(14px)'
  deep.drawImage(alphaCanvas, 0, 0)
  deep.filter = 'none'

  const alpha = new THREE.CanvasTexture(alphaCanvas)
  alpha.colorSpace = THREE.NoColorSpace
  const colorTexture = new THREE.CanvasTexture(colorCanvas)
  colorTexture.colorSpace = THREE.SRGBColorSpace
  const deepAlpha = new THREE.CanvasTexture(deepCanvas)
  deepAlpha.colorSpace = THREE.NoColorSpace
  sharedTextures = { alpha, color: colorTexture, deepAlpha }
  return sharedTextures
}

const SEGMENTS = 14

function WaterShadowView({ shadow }: { shadow: WaterShadow }) {
  const meshRef = useRef<THREE.Mesh>(null)
  const deepRef = useRef<THREE.Mesh>(null)
  const { geometry, basePositions, material, deepMaterial } = useMemo(() => {
    // Couchée, avant vers -Z local (le haut du canvas)
    const geometry = new THREE.PlaneGeometry(SHADOW_WIDTH, SHADOW_LENGTH, SEGMENTS, SEGMENTS).rotateX(-Math.PI / 2)
    const basePositions = Float32Array.from(geometry.getAttribute('position').array as Float32Array)
    const textures = buildShadowTextures()
    const material = new THREE.MeshBasicMaterial({
      map: textures.color,
      alphaMap: textures.alpha,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const deepMaterial = new THREE.MeshBasicMaterial({
      color: '#000000',
      alphaMap: textures.deepAlpha,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    return { geometry, basePositions, material, deepMaterial }
  }, [])
  // Les textures sont partagées par les deux Ombres et gardées pour tout le
  // jeu : seuls la géométrie et les matériaux sont libérés
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
      deepMaterial.dispose()
    },
    [geometry, material, deepMaterial],
  )

  const state = useRef({
    visibility: 0,
    time: 0,
    trail: 0,
    lastPhase: shadow.phase,
    grabDone: false,
    deathStarted: false,
    // Position et cap de la couche profonde (en retard sur la masse)
    deep: { x: shadow.x, z: shadow.z, heading: shadow.heading },
  })

  useFrame(({ camera }, delta) => {
    shadow.step(delta)
    const s = state.current
    s.time += delta
    const phase = shadow.phase
    const surface = shadow.def.surfaceY()

    // Apparition / disparition en fondu (elle sort de son repaire, y rentre)
    let target = phase === 'dormant' ? 0 : 1
    if (phase === 'leave') {
      const toLair = Math.hypot(shadow.x - shadow.def.lair.x, shadow.z - shadow.def.lair.z)
      target = Math.min(1, toLair / 2)
    }
    s.visibility = THREE.MathUtils.damp(s.visibility, target, target > s.visibility ? 1.4 : 3, delta)
    const visible = s.visibility > 0.01

    // Réveil : un cri étouffé, depuis son repaire
    const worldCamera = camera.getWorldPosition(cameraPosition)
    const heard = hear(camera, worldCamera, shadow.x, surface, shadow.z)
    if (phase === 'approach' && s.lastPhase === 'dormant') playShadowWake(heard.volume)
    // Elle fonce : le même cri, plus fort
    if (phase === 'charge' && s.lastPhase !== 'charge') playShadowWake(Math.min(1, heard.volume * 1.3 + 0.2))
    if (phase !== s.lastPhase) {
      s.grabDone = false
      s.deathStarted = false
    }
    s.lastPhase = phase

    // --- Attaque
    if (phase === 'attack' && shadow.victim) {
      const local = shadow.victim === shadowLocalRole()
      // Chez le joueur tué : sa mort, bloquée juste avant la prise
      if (local && !s.deathStarted && !isPlayerDead()) {
        s.deathStarted = true
        startDrownDeath(shadow, Math.max(0, shadow.tuning.LUNGE_TIME - shadow.phaseTime - LOCK_BEFORE_GRAB))
      }
      // La prise : grognement, éclaboussure, et le joueur tiré au fond
      if (!s.grabDone && shadow.phaseTime >= shadow.tuning.LUNGE_TIME) {
        s.grabDone = true
        const at = shadow.victimAt
        playShadowGrab(local ? 1 : hear(camera, worldCamera, at.x, surface, at.z, 24).volume)
        spawnWaterRipple(at.x, surface, at.z, 1.8, 1, 28)
        spawnWaterRipple(at.x, surface, at.z, 1.1, 0.9, 0)
        if (local && s.deathStarted) startDrag(shadow, surface)
      }
    }

    // --- Sillage : de petits ronds devant elle quand elle file
    const headX = shadow.x + Math.sin(shadow.heading) * SHADOW_LENGTH * 0.4
    const headZ = shadow.z + Math.cos(shadow.heading) * SHADOW_LENGTH * 0.4
    s.trail += delta
    if (visible && shadow.speed > 0.5 && s.trail > 0.35 - Math.min(0.2, shadow.speed * 0.04)) {
      s.trail = 0
      spawnWaterRipple(headX, surface, headZ, 0.45 + Math.min(0.5, shadow.speed * 0.1), 0.35 * s.visibility)
    }

    // --- Grondement : le plus proche des bassins l'emporte (voir ShadowRumble)
    rumble.set(shadow.def.id, { volume: heard.volume * s.visibility * 0.9, pan: heard.pan })

    // --- Dessin : la masse pulse en lobes, s'étire quand elle file, ses
    // filaments ondulent derrière elle ; elle se tord pendant la prise
    const mesh = meshRef.current
    const deepMesh = deepRef.current
    if (!mesh || !deepMesh) return
    mesh.visible = visible
    deepMesh.visible = visible
    if (!visible) {
      s.deep.x = shadow.x
      s.deep.z = shadow.z
      s.deep.heading = shadow.heading
      return
    }
    // Couche profonde : rattrape la masse avec du retard
    const follow = 1 - Math.exp(-DEEP_FOLLOW * delta)
    s.deep.x += (shadow.x - s.deep.x) * follow
    s.deep.z += (shadow.z - s.deep.z) * follow
    let turn = shadow.heading - s.deep.heading
    turn = Math.atan2(Math.sin(turn), Math.cos(turn))
    s.deep.heading += turn * follow
    material.opacity = SHADOW_OPACITY * s.visibility
    deepMaterial.opacity = DEEP_OPACITY * s.visibility
    mesh.position.set(shadow.x, surface + SURFACE_OFFSET + 0.004, shadow.z)
    mesh.rotation.y = shadow.heading + Math.PI
    deepMesh.position.set(s.deep.x, surface + SURFACE_OFFSET, s.deep.z)
    deepMesh.rotation.y = s.deep.heading + Math.PI
    const thrash = phase === 'attack' && shadow.phaseTime > shadow.tuning.LUNGE_TIME ? 1 : 0
    const stretch = 1 + Math.min(0.08, shadow.speed * 0.02)
    const squeeze = 1 / Math.sqrt(stretch)
    const t = s.time
    const tailWave = 1.6 + Math.min(4, shadow.speed * 1.2) + thrash * 6
    const position = geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < position.count; i++) {
      const x = basePositions[i * 3]
      const z = basePositions[i * 3 + 2]
      const angle = Math.atan2(x, z)
      // Lobes qui gonflent et se creusent lentement (vite à la prise)
      const pulse =
        1 +
        0.07 * Math.sin(3 * angle + t * 1.1) +
        0.05 * Math.sin(5 * angle - t * 1.7) +
        thrash * 0.12 * Math.sin(7 * angle + t * 9)
      // Arrière (+Z local) : le bord ondule un peu
      const back = Math.max(0, z / (SHADOW_LENGTH / 2))
      const wave = Math.sin(t * tailWave - back * 4) * 0.05 * back * back
      position.setX(i, x * pulse * squeeze + wave)
      position.setZ(i, z * pulse * stretch)
    }
    position.needsUpdate = true
  })

  return (
    <>
      <mesh
        ref={deepRef}
        geometry={geometry}
        material={deepMaterial}
        scale={[DEEP_SCALE, 1, DEEP_SCALE]}
        renderOrder={2.4}
        frustumCulled={false}
        visible={false}
      />
      <mesh ref={meshRef} geometry={geometry} material={material} renderOrder={2.5} frustumCulled={false} visible={false} />
    </>
  )
}

const cameraPosition = new THREE.Vector3()
const cameraRight = new THREE.Vector3()
const toSource = new THREE.Vector3()
function hear(camera: THREE.Camera, from: THREE.Vector3, x: number, y: number, z: number, reach = 18) {
  toSource.set(x - from.x, y - from.y, z - from.z)
  const distance = toSource.length()
  const volume = Math.pow(THREE.MathUtils.clamp(1 - (distance - 2) / reach, 0, 1), 1.4)
  cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion)
  const pan = distance > 0.01 ? toSource.normalize().dot(cameraRight) * 0.85 : 0
  return { volume, pan }
}

// --- Mort du joueur local par noyade
function startDrownDeath(shadow: WaterShadow, lockAt: number) {
  const startYaw = getLookState().yaw
  const startPitch = getLookState().pitch
  const at = { x: shadow.victimAt.x, z: shadow.victimAt.z }
  triggerDeath({
    lockAt,
    place: () => {
      // Regard : d'abord vers l'Ombre qui arrive (sous soi, devant), puis,
      // tiré au fond, vers la surface qui s'éloigne, en se débattant
      const dx = shadow.x - playerPosition.x
      const dz = shadow.z - playerPosition.z
      const yaw = Math.hypot(dx, dz) > 0.3 ? Math.atan2(-dx, -dz) : startYaw
      const lockedAt = lockAt
      return {
        monsterX: at.x,
        monsterZ: at.z,
        hideMonster: true,
        breathing: false,
        scream: () => {},
        revealAt: lockedAt + DROWN_REVEAL_AT,
        effect: 'drown',
        look: (t: number) => {
          const u = t - lockedAt
          const down = -1.05
          const up = 1.15
          const k = THREE.MathUtils.smoothstep(u, 0.15, 1.1)
          const struggle = u > 0.15 ? 0.06 * Math.sin(u * 23) + 0.04 * Math.sin(u * 37) : 0
          const pitch = u < 0.15 ? THREE.MathUtils.lerp(startPitch, down, u / 0.15) : THREE.MathUtils.lerp(down, up, k)
          return { yaw: yaw + struggle + 0.25 * k, pitch: pitch + struggle * 0.7 }
        },
      }
    },
  })
}

// Le joueur tué est tiré au fond : une chute brutale (visible par l'autre),
// puis caché à l'autre joueur et entraîné vers le fond, où il reste jusqu'à
// la réapparition (qui annule le déplacement)
function startDrag(shadow: WaterShadow, surface: number) {
  const x = playerPosition.x
  const z = playerPosition.z
  const feetY = playerPosition.y - getEyeHeight()
  const bottom = groundHeightAt(x, z, surface)
  const deepY = Math.max(bottom + 0.05, surface - 2.6)
  // Un peu entraîné dans la direction d'où elle venait
  const pullX = x + Math.sin(shadow.heading) * 0.6
  const pullZ = z + Math.cos(shadow.heading) * 0.6
  requestScriptedMove(
    [
      { x, z, feetY, t: 0 },
      { x, z, feetY: Math.max(deepY, feetY - 1), t: 0.3, segment: { hidden: true } },
      { x: pullX, z: pullZ, feetY: deepY, t: 1.2, segment: { hidden: true } },
      { x: pullX, z: pullZ, feetY: deepY, t: 600, segment: { hidden: true } },
    ],
    600,
    { passThrough: true, eyeHeight: DRAG_EYE_HEIGHT, animation: 'treadwater' },
  )
}

// Grondement : une seule boucle, réglée sur l'Ombre la mieux entendue
const rumble = new Map<string, { volume: number; pan: number }>()
function ShadowRumble() {
  useEffect(() => () => setShadowRumble(0, 0), [])
  useFrame(() => {
    let best = { volume: 0, pan: 0 }
    for (const value of rumble.values()) if (value.volume > best.volume) best = value
    setShadowRumble(best.volume, best.pan)
  })
  return null
}

// Sous l'eau pendant la noyade : brouillard bleu-vert très proche (seules
// les valeurs du brouillard changent : pas de recompilation)
const UNDERWATER_FOG = new THREE.Color('#06262c')
function DrownFog() {
  const { scene, camera } = useThree()
  const saved = useRef<{ color: THREE.Color; near: number; far: number } | null>(null)
  const position = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const fog = scene.fog as THREE.Fog | null
    if (!fog || !('near' in fog)) return
    const jumpscare = getJumpscare()
    let under = false
    if (getDeathPhase() === 'jumpscare' && jumpscare?.effect === 'drown') {
      camera.getWorldPosition(position)
      const surface = waterSurfaceAt(position.x, position.z)
      under = surface !== null && position.y < surface
    }
    if (under) {
      if (!saved.current) saved.current = { color: fog.color.clone(), near: fog.near, far: fog.far }
      fog.color.copy(UNDERWATER_FOG)
      fog.near = 0.2
      fog.far = 6
    } else if (saved.current) {
      fog.color.copy(saved.current.color)
      fog.near = saved.current.near
      fog.far = saved.current.far
      saved.current = null
    }
  })
  return null
}

// Toutes les Ombres aquatiques (montées une fois, dans le Canvas)
export function WaterShadows() {
  return (
    <>
      {WATER_SHADOWS.map((shadow) => (
        <WaterShadowView key={shadow.def.id} shadow={shadow} />
      ))}
      <ShadowRumble />
      <DrownFog />
    </>
  )
}
