import { perfFlag } from '../debug/perfFlags'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { nearbyLightLevel } from './skinMaterial'

// CAUSTIQUES : le réseau de lignes lumineuses qui ondule au fond d'une
// piscine (la lumière concentrée par les vagues de la surface).
//
// Un motif de cellules (bruit de Voronoï) dont on garde les frontières,
// calculé UNE fois au chargement dans une petite texture qui se répète sans
// raccord (avant : recalculé pour chaque pixel à chaque image, coûteux sur
// un fond de bassin qui remplit l'écran). Le shader lit cette texture deux
// fois, à deux tailles, défilant dans deux directions et légèrement
// tordues : un réseau qui ondule et ne se répète jamais à l'identique. Le motif est posé sur un plan
// collé au fond et aux parois du bassin, et AJOUTÉ à leur couleur (mélange
// additif) : il ne fait qu'éclaircir le carrelage dessous.
//
// Les caustiques ne sont pas une vraie lumière : comme les reflets du métal,
// leur force suit l'éclairage autour du bassin (sinon elles brilleraient
// dans le noir), et elles s'effacent dans le brouillard.

// Force maximale (sous une salle bien éclairée)
const CAUSTICS_STRENGTH = 0.32
// Nombre de cellules par mètre
const CAUSTICS_SCALE = 1.5
const CAUSTICS_COLOR = new THREE.Color('#d8fbff')
// Texture : TEXTURE_CELLS × TEXTURE_CELLS cellules sur TEXTURE_SIZE pixels
const TEXTURE_SIZE = 256
const TEXTURE_CELLS = 6

// Frontières des cellules de Voronoï (1 sur une frontière, 0 au cœur), sur
// une grille qui boucle (la cellule après la dernière est la première) :
// la texture se répète sans raccord visible
let causticsTexture: THREE.DataTexture | null = null
function getCausticsTexture() {
  if (causticsTexture) return causticsTexture
  // Tirage pseudo-aléatoire fixe : le même motif à chaque partie
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const points = Array.from({ length: TEXTURE_CELLS * TEXTURE_CELLS }, () => [0.1 + 0.8 * random(), 0.1 + 0.8 * random()])
  const data = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE)
  const wrap = (i: number) => (i + TEXTURE_CELLS) % TEXTURE_CELLS
  for (let py = 0; py < TEXTURE_SIZE; py++) {
    for (let px = 0; px < TEXTURE_SIZE; px++) {
      const x = ((px + 0.5) / TEXTURE_SIZE) * TEXTURE_CELLS
      const y = ((py + 0.5) / TEXTURE_SIZE) * TEXTURE_CELLS
      const cx = Math.floor(x)
      const cy = Math.floor(y)
      let nearest = 8
      let second = 8
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const [ox, oy] = points[wrap(cy + j) * TEXTURE_CELLS + wrap(cx + i)]
          const d = Math.hypot(cx + i + ox - x, cy + j + oy - y)
          if (d < nearest) {
            second = nearest
            nearest = d
          } else if (d < second) {
            second = d
          }
        }
      }
      const edge = 1 - THREE.MathUtils.smoothstep(second - nearest, 0, 0.16)
      data[py * TEXTURE_SIZE + px] = Math.round(edge * 255)
    }
  }
  causticsTexture = new THREE.DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE, THREE.RedFormat, THREE.UnsignedByteType)
  causticsTexture.wrapS = causticsTexture.wrapT = THREE.RepeatWrapping
  causticsTexture.magFilter = THREE.LinearFilter
  causticsTexture.minFilter = THREE.LinearMipmapLinearFilter
  causticsTexture.generateMipmaps = true
  causticsTexture.needsUpdate = true
  return causticsTexture
}

const vertexShader = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec4 worldPosition = modelMatrix * vec4( position, 1.0 );
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize( mat3( modelMatrix ) * normal );
    vec4 mvPosition = viewMatrix * worldPosition;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;
  uniform sampler2D uPattern;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    // Projection selon la face : le fond utilise (x, z), une paroi le long
    // de X utilise (x, y), une paroi le long de Z utilise (z, y)
    vec3 n = abs( vWorldNormal );
    vec2 p = n.y > 0.5 ? vWorldPosition.xz : ( n.x > 0.5 ? vWorldPosition.zy : vWorldPosition.xy );
    p *= ${CAUSTICS_SCALE.toFixed(2)};
    // Légère torsion qui ondule : des lignes courbes plutôt que droites
    p += 0.18 * vec2( sin( p.y * 1.9 + uTime * 0.7 ), cos( p.x * 2.1 + uTime * 0.6 ) );

    // Coordonnées en cellules → en répétitions de la texture
    vec2 uv = p / ${TEXTURE_CELLS.toFixed(1)};
    float caustic = texture2D( uPattern, uv + uTime * vec2( 0.012, 0.007 ) ).r * 0.65
      + texture2D( uPattern, uv * 0.71 + vec2( 0.37, 0.61 ) - uTime * vec2( 0.008, 0.011 ) ).r * 0.45;
    vec3 color = uColor * caustic * uIntensity;

    #ifdef USE_FOG
      // Mélange additif : on efface l'ajout dans le brouillard au lieu d'y
      // mélanger la couleur du brouillard
      color *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    gl_FragColor = vec4( color, 1.0 );
  }
`

// Un matériau par bassin (sa force suit l'éclairage autour de son centre)
export function useCausticsMaterial(at: { x: number; z: number }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uColor: { value: CAUSTICS_COLOR },
          uPattern: { value: getCausticsTexture() },
        },
        fog: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        // Collé au carrelage : passe devant lui sans scintiller
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        // Mesure de performance (outil de développement)
        visible: !perfFlag('nocaustics'),
      }),
    [],
  )

  const materialRef = useRef(material)
  useEffect(() => {
    materialRef.current = material
  }, [material])
  const { x, z } = at
  useFrame(({ clock }) => {
    const { uniforms } = materialRef.current
    uniforms.uTime.value = clock.elapsedTime
    uniforms.uIntensity.value = CAUSTICS_STRENGTH * nearbyLightLevel(x, z)
  })

  useEffect(() => () => material.dispose(), [material])

  return material
}
