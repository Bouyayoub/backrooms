import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { FLOOR_Y, ROOM_HEIGHT } from './dimensions'
import { castCameraRay } from './colliders'
import { isOnMinus2 } from './zoneConfig'
import { getMazePipes, type PipeLeak } from '../gameplay/mazePipes'
import { useMaze } from '../gameplay/mazeState'
import { localBeam, remoteBeam } from '../flashlight/chestFlashlight'
import { BEAM_ANGLE, BEAM_DISTANCE, BEAM_INTENSITY, BEAM_PENUMBRA } from '../flashlight/flashlightConfig'
import { getLookState } from '../input/lookInput'
import { setSteamHiss } from '../audio/soundManager'

// LA VAPEUR DES FUITES DU LABYRINTHE DU -2 (emplacements : gameplay/mazePipes).
// Des particules (un seul nuage de points, un seul appel de dessin) jaillissent
// de chaque fuite, ralentissent, montent et s'étalent sous le plafond.
// Elles ne reçoivent AUCUNE lumière de la scène : leur éclairage est calculé
// dans le shader à partir des deux faisceaux (le sien, celui de l'allié).
// Hors du cône, elles sont transparentes : la vapeur n'apparaît que dans la
// lampe, comme une vraie vapeur dans le noir.
// Son : un sifflement en boucle, dont le volume et le côté (gauche/droite)
// viennent des fuites proches, assourdi derrière un mur.

const PER_LEAK = 40
const CEILING_Y = FLOOR_Y + ROOM_HEIGHT
const DRAG = 1.1 // freinage du jet (par seconde)
const BUOYANCY = 0.35 // la vapeur monte (m/s²)
const SMOKE_GREY = 0.85
// La vapeur renvoie beaucoup la lumière de la lampe : plus claire que le
// béton éclairé derrière elle, sinon elle s'y confond
const SCATTER = 2.6

// Son : audible jusqu'à HISS_RANGE m, assourdi derrière un mur
const HISS_RANGE = 10
const HISS_VOLUME = 0.32
const HISS_OCCLUDED = 0.35
const HISS_RAY_INTERVAL = 0.25

// Bouffée de vapeur (texture faite en code) : quelques disques flous
// superposés, pour un contour irrégulier
function buildPuffTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  c.fillStyle = '#000'
  c.fillRect(0, 0, size, size)
  const blobs: [number, number, number, number][] = [
    [0.5, 0.5, 0.3, 0.55],
    [0.38, 0.42, 0.2, 0.45],
    [0.62, 0.45, 0.22, 0.4],
    [0.47, 0.62, 0.2, 0.45],
    [0.6, 0.62, 0.15, 0.35],
    [0.36, 0.6, 0.14, 0.3],
  ]
  for (const [x, y, r, a] of blobs) {
    const g = c.createRadialGradient(x * size, y * size, 0, x * size, y * size, r * size)
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, size, size)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  return texture
}

const vertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aSpin;
  uniform vec3 uLensA;
  uniform vec3 uDirA;
  uniform float uPowA;
  uniform vec3 uLensB;
  uniform vec3 uDirB;
  uniform float uPowB;
  uniform float uCosOuter;
  uniform float uCosInner;
  uniform float uRange;
  uniform float uScale;
  varying float vAlpha;
  varying float vLight;
  varying float vSpin;

  // Même forme que la vraie lampe : cône à bord adouci, portée limitée
  float beam(vec3 p, vec3 lens, vec3 dir, float power) {
    vec3 toP = p - lens;
    float d = max(length(toP), 0.05);
    float cone = smoothstep(uCosOuter, uCosInner, dot(toP / d, dir));
    float range = pow(clamp(1.0 - d / uRange, 0.0, 1.0), 1.5);
    return power * cone * range / (1.0 + 0.06 * d * d);
  }

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(-mv.z, 0.05);
    vLight = beam(position, uLensA, uDirA, uPowA) + beam(position, uLensB, uDirB, uPowB);
    vAlpha = aAlpha;
    vSpin = aSpin;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uGrey;
  uniform float uScatter;
  varying float vAlpha;
  varying float vLight;
  varying float vSpin;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float s = sin(vSpin);
    float c = cos(vSpin);
    uv = mat2(c, -s, s, c) * uv;
    float density = texture2D(uMap, uv + 0.5).r;
    float light = clamp(vLight * uScatter, 0.0, 1.6);
    float alpha = density * vAlpha * min(light, 1.0);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vec3(uGrey * light), alpha);
  }
`

type Particles = {
  leaks: PipeLeak[]
  geometry: THREE.BufferGeometry
  position: Float32Array
  size: Float32Array
  alpha: Float32Array
  spin: Float32Array
  velocity: Float32Array
  age: Float32Array
  life: Float32Array
  phase: Float32Array // décalage de l'intermittence, par fuite
}

function buildParticles(leaks: PipeLeak[]): Particles {
  const count = leaks.length * PER_LEAK
  const geometry = new THREE.BufferGeometry()
  const position = new Float32Array(count * 3)
  const size = new Float32Array(count)
  const alpha = new Float32Array(count)
  const spin = new Float32Array(count)
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('aSpin', new THREE.BufferAttribute(spin, 1).setUsage(THREE.DynamicDrawUsage))
  const life = new Float32Array(count)
  const age = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    life[i] = 2.2 + Math.random() * 1.2
    // Départs étalés : le jet est déjà formé quand on arrive
    age[i] = Math.random() * life[i]
    spin[i] = Math.random() * Math.PI * 2
  }
  const phase = new Float32Array(leaks.length).map(() => Math.random() * 100)
  return { leaks, geometry, position, size, alpha, spin, velocity: new Float32Array(count * 3), age, life, phase }
}

// Force de la fuite (0..1) : un souffle continu qui crachote par moments
function leakStrength(time: number, phase: number) {
  const t = time + phase
  const slow = 0.65 + 0.35 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1.3)
  const sputter = Math.sin(t * 5.3) * Math.sin(t * 3.1 + 0.4) > 0.55 ? 0.4 : 1
  return Math.max(0, Math.min(1, slow * sputter))
}

function respawn(p: Particles, i: number, leak: PipeLeak) {
  const j = i * 3
  p.position[j] = leak.at[0]
  p.position[j + 1] = leak.at[1]
  p.position[j + 2] = leak.at[2]
  const speed = 1.5 + Math.random() * 0.9
  // Jet un peu ouvert autour de sa direction
  p.velocity[j] = (leak.dir[0] + (Math.random() - 0.5) * 0.35) * speed
  p.velocity[j + 1] = (leak.dir[1] + (Math.random() - 0.5) * 0.35) * speed
  p.velocity[j + 2] = (leak.dir[2] + (Math.random() - 0.5) * 0.35) * speed
  p.age[i] = 0
  p.life[i] = 2.2 + Math.random() * 1.2
}

const listener = new THREE.Vector3()
const leakPoint = new THREE.Vector3()

export function MazeSteam() {
  const maze = useMaze()
  const leaks = getMazePipes(maze).leaks
  const particles = useMemo(() => buildParticles(leaks), [leaks])
  useEffect(() => () => particles.geometry.dispose(), [particles])
  // Visibilité de chaque fuite pour le son (rayon vers le joueur), mise à
  // jour quelques fois par seconde
  const hearing = useMemo(() => ({ clear: leaks.map(() => true), timer: 0 }), [leaks])

  const texture = useMemo(() => buildPuffTexture(), [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uMap: { value: texture },
          uGrey: { value: SMOKE_GREY },
          uScatter: { value: SCATTER },
          uLensA: { value: new THREE.Vector3() },
          uDirA: { value: new THREE.Vector3(0, 0, -1) },
          uPowA: { value: 0 },
          uLensB: { value: new THREE.Vector3() },
          uDirB: { value: new THREE.Vector3(0, 0, -1) },
          uPowB: { value: 0 },
          uCosOuter: { value: Math.cos(BEAM_ANGLE) },
          uCosInner: { value: Math.cos(BEAM_ANGLE * (1 - BEAM_PENUMBRA)) },
          uRange: { value: BEAM_DISTANCE },
          uScale: { value: 300 },
        },
      }),
    [texture],
  )
  useEffect(
    () => () => {
      material.dispose()
      texture.dispose()
    },
    [material, texture],
  )
  const points = useMemo(() => {
    const object = new THREE.Points(particles.geometry, material)
    object.frustumCulled = false
    return object
  }, [particles, material])

  // Le son s'arrête si le composant disparaît
  useEffect(() => () => setSteamHiss(0, 0), [])

  useFrame(({ camera, size, clock }, delta) => {
    camera.getWorldPosition(listener)
    const active = isOnMinus2(listener.x) && leaks.length > 0
    points.visible = active
    if (!active) {
      setSteamHiss(0, 0)
      return
    }
    const dt = Math.min(delta, 0.05)
    const time = clock.elapsedTime

    // --- Faisceaux
    const u = material.uniforms
    u.uLensA.value.copy(localBeam.lens)
    u.uDirA.value.copy(localBeam.dir)
    u.uPowA.value = localBeam.intensity / BEAM_INTENSITY
    u.uLensB.value.copy(remoteBeam.lens)
    u.uDirB.value.copy(remoteBeam.dir)
    u.uPowB.value = remoteBeam.intensity / BEAM_INTENSITY
    // Taille en pixels d'un point de 1 m à 1 m de distance
    u.uScale.value = (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5] * size.height * 0.5

    // --- Particules
    const p = particles
    leaks.forEach((leak, l) => {
      const strength = leakStrength(time, p.phase[l])
      for (let k = 0; k < PER_LEAK; k++) {
        const i = l * PER_LEAK + k
        const j = i * 3
        p.age[i] += dt
        if (p.age[i] >= p.life[i]) respawn(p, i, leak)
        const damping = Math.exp(-DRAG * dt)
        p.velocity[j] *= damping
        p.velocity[j + 1] = p.velocity[j + 1] * damping + BUOYANCY * dt
        p.velocity[j + 2] *= damping
        // Remous : une légère dérive qui varie d'une bouffée à l'autre
        const swirl = Math.sin(time * 1.7 + p.spin[i] * 3) * 0.12
        p.position[j] += (p.velocity[j] + swirl) * dt
        p.position[j + 1] += p.velocity[j + 1] * dt
        p.position[j + 2] += (p.velocity[j + 2] - swirl) * dt
        const t = p.age[i] / p.life[i]
        p.size[i] = 0.1 + 1.5 * Math.pow(t, 0.6)
        // Sous le plafond, elle s'étale ; au ras du sol, elle glisse dessus.
        // Marge selon la taille de la bouffée : une bouffée qui traverse une
        // surface y est coupée net
        const margin = 0.08 + p.size[i] * 0.3
        if (p.position[j + 1] > CEILING_Y - margin) {
          p.position[j + 1] = CEILING_Y - margin
          p.velocity[j + 1] = Math.min(0, p.velocity[j + 1])
        } else if (p.position[j + 1] < FLOOR_Y + margin) {
          p.position[j + 1] = FLOOR_Y + margin
          p.velocity[j + 1] = Math.max(0, p.velocity[j + 1])
        }
        p.alpha[i] = 0.75 * Math.min(1, t / 0.1) * Math.pow(1 - t, 1.5) * strength
        p.spin[i] += dt * 0.4
      }
    })
    const attributes = p.geometry.attributes
    attributes.position.needsUpdate = true
    attributes.aSize.needsUpdate = true
    attributes.aAlpha.needsUpdate = true
    attributes.aSpin.needsUpdate = true

    // --- Son
    hearing.timer -= dt
    const testRays = hearing.timer <= 0
    if (testRays) hearing.timer = HISS_RAY_INTERVAL
    const { yaw } = getLookState()
    const rightX = Math.cos(yaw)
    const rightZ = -Math.sin(yaw)
    let energy = 0
    let pan = 0
    leaks.forEach((leak, l) => {
      leakPoint.set(...leak.at)
      const distance = leakPoint.distanceTo(listener)
      if (distance > HISS_RANGE) return
      if (testRays) hearing.clear[l] = castCameraRay(listener, leakPoint, 0, FLOOR_Y, CEILING_Y) > 0.97
      const level = Math.pow(1 - distance / HISS_RANGE, 2) * (hearing.clear[l] ? 1 : HISS_OCCLUDED) * (0.6 + 0.4 * leakStrength(time, p.phase[l]))
      const side = distance > 0.01 ? ((leakPoint.x - listener.x) * rightX + (leakPoint.z - listener.z) * rightZ) / distance : 0
      energy += level
      pan += side * level
    })
    setSteamHiss(Math.min(1, energy) * HISS_VOLUME, energy > 0 ? (pan / energy) * 0.8 : 0)
  })

  return <primitive object={points} />
}
