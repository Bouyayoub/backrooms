import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { onNoise, type NoiseEvent } from '../gameplay/noiseState'
import { waterSurfaceAt } from './water'
import { playWaterStep } from '../audio/soundManager'
import { playerPosition, isWading } from '../player/playerState'
import { getRemoteState } from '../network/remotePlayerState'

// RONDS DANS L'EAU ET ÉCLABOUSSURES, pour toutes les eaux peu profondes où
// l'on marche (salle B1). Monté une fois pour tout le jeu.
// - À chaque pas dans l'eau (bruit 'wade', voir noiseState) : un rond qui
//   s'élargit et s'efface, et quelques gouttes projetées. Les pas de l'autre
//   joueur arrivent par le même canal : mêmes effets, et son pas éclaboussant
//   joué selon sa distance.
// - Immobile dans l'eau : de petits ronds de temps en temps autour des jambes.
//
// Coût : un seul InstancedMesh (tous les ronds, un seul dessin) et un seul
// nuage de points (toutes les gouttes). Matériaux compilés au chargement.

const MAX_RIPPLES = 32
const RIPPLE_LIFE = 1.6 // s
const MAX_DROPS = 96
const DROP_GRAVITY = 9
const IDLE_RIPPLE_EVERY = 1.4 // s
// Distance au-delà de laquelle on n'entend plus les pas de l'autre joueur
const REMOTE_HEARING = 16

// Taille (rayon, m) et force du rond selon le bruit
const RIPPLE_SIZE: Partial<Record<NoiseEvent['kind'], { radius: number; strength: number; drops: number }>> = {
  wade: { radius: 0.9, strength: 0.75, drops: 7 },
  'wade-quiet': { radius: 0.45, strength: 0.4, drops: 0 },
  'splash-land': { radius: 1.6, strength: 1, drops: 22 },
  swim: { radius: 1.1, strength: 0.8, drops: 10 },
}
const IDLE_RIPPLE = { radius: 0.4, strength: 0.3 }

// Rond : un carré couché, dessiné en anneau par le shader selon son âge
// (aStart = instant de naissance). Deux anneaux, l'un dans l'autre.
const rippleMaterial = new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
  vertexShader: /* glsl */ `
    #include <fog_pars_vertex>
    attribute float aStart;
    attribute float aStrength;
    uniform float uTime;
    varying vec2 vUv;
    varying float vAge;
    varying float vStrength;
    void main() {
      vUv = uv * 2.0 - 1.0;
      vAge = ( uTime - aStart ) / ${RIPPLE_LIFE.toFixed(2)};
      vStrength = aStrength;
      vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    #include <common>
    #include <fog_pars_fragment>
    varying vec2 vUv;
    varying float vAge;
    varying float vStrength;
    void main() {
      if ( vAge < 0.0 || vAge > 1.0 ) discard;
      float r = length( vUv );
      float grow = 1.0 - pow( 1.0 - vAge, 2.0 );
      float width = 0.06 + 0.07 * vAge;
      // Une onde : crête claire à l'avant, creux sombre juste derrière
      // (visible sur une eau claire comme sur une eau sombre), et une
      // seconde onde plus petite à l'intérieur
      float d1 = r - grow;
      float d2 = r - grow * 0.6;
      float crest = smoothstep( width, 0.0, abs( d1 - width * 0.5 ) ) + 0.6 * smoothstep( width, 0.0, abs( d2 - width * 0.5 ) );
      float trough = smoothstep( width, 0.0, abs( d1 + width * 0.6 ) ) + 0.6 * smoothstep( width, 0.0, abs( d2 + width * 0.6 ) );
      float fade = pow( 1.0 - vAge, 1.5 ) * vStrength;
      float a = max( crest * 0.7, trough * 0.45 ) * fade;
      if ( a < 0.01 ) discard;
      vec3 color = crest >= trough ? vec3( 0.95, 1.0, 0.97 ) : vec3( 0.05, 0.09, 0.08 );
      gl_FragColor = vec4( color, a );
      #include <fog_fragment>
    }
  `,
  transparent: true,
  depthWrite: false,
  fog: true,
})

const dropMaterial = new THREE.PointsMaterial({
  color: '#dcebe6',
  size: 0.035,
  transparent: true,
  opacity: 0.75,
  depthWrite: false,
})

type Drop = { x: number; y: number; z: number; vx: number; vy: number; vz: number; floor: number; alive: boolean }

// Ronds demandés par d'autres systèmes (sillage de l'Ombre aquatique,
// éclaboussure de sa prise), traités à l'image suivante
type RippleRequest = { x: number; y: number; z: number; radius: number; strength: number; drops: number }
const requests: RippleRequest[] = []
export function spawnWaterRipple(x: number, y: number, z: number, radius: number, strength: number, drops = 0) {
  if (requests.length < 16) requests.push({ x, y, z, radius, strength, drops })
}

const matrix = new THREE.Matrix4()
const HIDDEN = new THREE.Matrix4().makeTranslation(0, -100, 0)

export function WaterRipples() {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const pointsRef = useRef<THREE.Points>(null)

  const { geometry, startAttribute, strengthAttribute } = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    const startAttribute = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RIPPLES).fill(-100), 1)
    const strengthAttribute = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RIPPLES), 1)
    geometry.setAttribute('aStart', startAttribute)
    geometry.setAttribute('aStrength', strengthAttribute)
    return { geometry, startAttribute, strengthAttribute }
  }, [])
  const dropGeometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_DROPS * 3).fill(-100), 3))
    return g
  }, [])
  useEffect(
    () => () => {
      geometry.dispose()
      dropGeometry.dispose()
    },
    [geometry, dropGeometry],
  )

  const state = useRef({
    nextRipple: 0,
    nextDrop: 0,
    drops: Array.from({ length: MAX_DROPS }, (): Drop => ({ x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, floor: 0, alive: false })),
    time: 0,
    localIdle: 0,
    remoteIdle: 0,
    lastRemote: { x: 0, z: 0 },
  })

  useEffect(() => {
    const mesh = meshRef.current
    if (mesh) for (let i = 0; i < MAX_RIPPLES; i++) mesh.setMatrixAt(i, HIDDEN)
  }, [])

  // Nouveau rond (et gouttes) en (x, z), à la surface `y`
  const spawn = (x: number, y: number, z: number, radius: number, strength: number, drops: number) => {
    const mesh = meshRef.current
    if (!mesh) return
    const s = state.current
    const i = s.nextRipple
    s.nextRipple = (i + 1) % MAX_RIPPLES
    matrix.makeScale(radius, 1, radius).setPosition(x, y + 0.004, z)
    mesh.setMatrixAt(i, matrix)
    mesh.instanceMatrix.needsUpdate = true
    startAttribute.setX(i, s.time)
    strengthAttribute.setX(i, strength)
    startAttribute.needsUpdate = true
    strengthAttribute.needsUpdate = true
    for (let k = 0; k < drops; k++) {
      const drop = s.drops[s.nextDrop]
      s.nextDrop = (s.nextDrop + 1) % MAX_DROPS
      const angle = Math.random() * Math.PI * 2
      const out = 0.4 + Math.random() * 0.9
      drop.x = x + Math.cos(angle) * 0.15
      drop.z = z + Math.sin(angle) * 0.15
      drop.y = y + 0.02
      drop.vx = Math.cos(angle) * out
      drop.vz = Math.sin(angle) * out
      drop.vy = 1.1 + Math.random() * 1.3 * (drops > 10 ? 1.4 : 1)
      drop.floor = y
      drop.alive = true
    }
  }

  const spawnRef = useRef(spawn)
  useEffect(() => {
    spawnRef.current = spawn
  })

  useEffect(
    () =>
      onNoise((noise) => {
        const size = RIPPLE_SIZE[noise.kind]
        if (!size) return
        const surface = waterSurfaceAt(noise.x, noise.z)
        if (surface === null) return
        spawnRef.current(noise.x, surface, noise.z, size.radius, size.strength, size.drops)
        // Pas de l'autre joueur : on l'entend selon sa distance
        if (noise.remote && noise.kind !== 'wade-quiet') {
          const distance = Math.hypot(noise.x - playerPosition.x, noise.z - playerPosition.z)
          const volume = THREE.MathUtils.clamp(1 - distance / REMOTE_HEARING, 0, 1)
          if (volume > 0.02) playWaterStep((noise.kind === 'splash-land' ? 0.9 : 0.5) * volume, 1)
        }
      }),
    [],
  )

  useFrame((_, delta) => {
    const s = state.current
    s.time += delta
    rippleMaterial.uniforms.uTime.value = s.time
    while (requests.length > 0) {
      const r = requests.shift()!
      spawn(r.x, r.y, r.z, r.radius, r.strength, r.drops)
    }

    // Dans l'eau : de petits ronds réguliers autour des jambes (en plus de
    // ceux des pas)
    s.localIdle += delta
    if (isWading() && s.localIdle >= IDLE_RIPPLE_EVERY) {
      s.localIdle = 0
      const surface = waterSurfaceAt(playerPosition.x, playerPosition.z)
      if (surface !== null) spawn(playerPosition.x, surface, playerPosition.z, IDLE_RIPPLE.radius, IDLE_RIPPLE.strength, 0)
    }
    const remote = getRemoteState()
    s.remoteIdle += delta
    if (remote && !remote.hidden && s.remoteIdle >= IDLE_RIPPLE_EVERY) {
      s.remoteIdle = 0
      const surface = waterSurfaceAt(remote.x, remote.z)
      const feet = remote.y - remote.eyeHeight
      if (surface !== null && surface - feet > 0.05 && surface - feet < 1) {
        spawn(remote.x, surface, remote.z, IDLE_RIPPLE.radius, IDLE_RIPPLE.strength, 0)
      }
    }

    // Gouttes : chute libre jusqu'à la surface
    const positions = dropGeometry.getAttribute('position') as THREE.BufferAttribute
    let any = false
    for (let i = 0; i < MAX_DROPS; i++) {
      const drop = s.drops[i]
      if (!drop.alive) continue
      any = true
      drop.vy -= DROP_GRAVITY * delta
      drop.x += drop.vx * delta
      drop.y += drop.vy * delta
      drop.z += drop.vz * delta
      if (drop.y < drop.floor) {
        drop.alive = false
        drop.y = -100
      }
      positions.setXYZ(i, drop.x, drop.y, drop.z)
    }
    if (any) positions.needsUpdate = true
  })

  return (
    <>
      <instancedMesh
        ref={meshRef}
        args={[geometry, rippleMaterial, MAX_RIPPLES]}
        frustumCulled={false}
        renderOrder={3}
      />
      <points ref={pointsRef} geometry={dropGeometry} material={dropMaterial} frustumCulled={false} renderOrder={3} />
    </>
  )
}
