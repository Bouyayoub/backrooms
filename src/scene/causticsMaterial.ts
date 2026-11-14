import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { nearbyLightLevel } from './skinMaterial'

// CAUSTIQUES : le réseau de lignes lumineuses qui ondule au fond d'une
// piscine (la lumière concentrée par les vagues de la surface).
//
// Calculées dans le shader, sans texture : un motif de cellules (bruit de
// Voronoï) dont on garde les frontières, les points des cellules bougeant
// doucement. Deux couches de tailles différentes, légèrement tordues,
// donnent un réseau qui ne se répète jamais. Le motif est posé sur un plan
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
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  vec2 cellPoint( vec2 cell ) {
    vec2 p = vec2( dot( cell, vec2( 127.1, 311.7 ) ), dot( cell, vec2( 269.5, 183.3 ) ) );
    return fract( sin( p ) * 43758.5453 );
  }

  // 1 sur les frontières entre cellules, 0 au cœur des cellules
  float causticLayer( vec2 p, float t ) {
    vec2 cell = floor( p );
    vec2 local = fract( p );
    float nearest = 8.0;
    float second = 8.0;
    for ( int j = -1; j <= 1; j++ ) {
      for ( int i = -1; i <= 1; i++ ) {
        vec2 offset = vec2( float( i ), float( j ) );
        vec2 seed = cellPoint( cell + offset );
        vec2 point = 0.5 + 0.4 * sin( t + 6.2831 * seed );
        float d = length( offset + point - local );
        if ( d < nearest ) {
          second = nearest;
          nearest = d;
        } else if ( d < second ) {
          second = d;
        }
      }
    }
    return 1.0 - smoothstep( 0.0, 0.16, second - nearest );
  }

  void main() {
    // Projection selon la face : le fond utilise (x, z), une paroi le long
    // de X utilise (x, y), une paroi le long de Z utilise (z, y)
    vec3 n = abs( vWorldNormal );
    vec2 p = n.y > 0.5 ? vWorldPosition.xz : ( n.x > 0.5 ? vWorldPosition.zy : vWorldPosition.xy );
    p *= ${CAUSTICS_SCALE.toFixed(2)};
    // Légère torsion qui ondule : des lignes courbes plutôt que droites
    p += 0.18 * vec2( sin( p.y * 1.9 + uTime * 0.7 ), cos( p.x * 2.1 + uTime * 0.6 ) );

    float caustic = causticLayer( p, uTime * 0.8 ) * 0.65 + causticLayer( p * 0.71 + 3.7, uTime * 0.55 + 1.3 ) * 0.45;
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
        },
        fog: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        // Collé au carrelage : passe devant lui sans scintiller
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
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
