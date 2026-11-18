import { perfFlag } from '../debug/perfFlags'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { tileTexture } from './textureUtils'
import { getEnvironmentMap, nearbyLightLevel } from './skinMaterial'

// SURFACE DE L'EAU
//
// Un MeshPhongMaterial ordinaire (éclairé par les lumières du pool,
// reflets de la même pièce d'environnement que le métal ; Phong plutôt que
// Standard : l'eau couvre souvent tout l'écran, et le calcul est bien plus
// léger pour un rendu équivalent) dont on retouche
// le shader généré par Three.js (onBeforeCompile) :
// - relief : la même normal map lue deux fois, à deux échelles, défilant
//   dans deux directions ; leur somme ne se répète jamais à l'identique ;
// - petites vagues : les sommets du plan montent et descendent de
//   quelques millimètres ;
// - transparence de Fresnel : vue d'en haut, l'eau est claire et laisse voir
//   le fond ; vue de biais, elle devient opaque et reflète ;
// - teinte de profondeur : turquoise clair près des bords, plus sombre au
//   centre du bassin.
// Pas de vrais reflets (scène dessinée une seconde fois) : trop coûteux.

export const WATER_NORMAL_PATH = '/textures/pool/water_normal.jpg'

// Taille (m) d'une répétition de la normal map
const NORMAL_TILE_SIZE = 2.2
// Force du relief (1 = tel que dans la texture)
const NORMAL_STRENGTH = 0.35
// Hauteur des petites vagues (m)
const WAVE_AMPLITUDE = 0.012
// Opacité de l'eau vue de dessus, près des bords / au centre ; vue de biais,
// elle tend vers 1
// Deux teintes : l'eau claire des piscines, et l'eau stagnante des salles
// inondées de l'aile technique (B1), plus terne et moins profonde d'aspect
export type WaterStyle = 'clear' | 'murky'
const WATER_STYLES: Record<WaterStyle, { shallow: THREE.Color; deep: THREE.Color; opacityEdge: number; opacityCenter: number }> = {
  clear: { shallow: new THREE.Color('#7fd6d6'), deep: new THREE.Color('#1f7480'), opacityEdge: 0.4, opacityCenter: 0.62 },
  murky: { shallow: new THREE.Color('#6f8a72'), deep: new THREE.Color('#4a6656'), opacityEdge: 0.55, opacityCenter: 0.7 },
}
// Distance au bord (m) sur laquelle l'eau passe de claire à profonde
const EDGE_FADE = 1.4
// Part des reflets de l'environnement, suivant l'éclairage autour (comme
// le métal, voir skinMaterial) : sans lumière, l'eau ne brille pas dans le noir
const WATER_ENV_INTENSITY = 0.35

// Temps commun à toutes les surfaces d'eau
const timeUniform = { value: 0 }

function patchWaterShader(shader: THREE.WebGLProgramParametersWithUniforms, size: THREE.Vector2, style: WaterStyle) {
  const { shallow, deep, opacityEdge, opacityCenter } = WATER_STYLES[style]
  shader.uniforms.uTime = timeUniform
  shader.uniforms.uSize = { value: size }
  shader.uniforms.uShallow = { value: shallow }
  shader.uniforms.uDeep = { value: deep }
  shader.uniforms.uOpacity = { value: new THREE.Vector2(opacityEdge, opacityCenter) }

  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      varying vec2 vWaterUv;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vWaterUv = uv;
      // Le plan est couché : son axe z local est la verticale
      vec2 wavePos = ( modelMatrix * vec4( position, 1.0 ) ).xz;
      transformed.z += ${WAVE_AMPLITUDE.toFixed(4)} * (
        sin( wavePos.x * 1.7 + uTime * 1.1 ) +
        sin( wavePos.y * 2.3 - uTime * 0.9 ) +
        0.5 * sin( ( wavePos.x + wavePos.y ) * 3.1 + uTime * 1.7 )
      );`,
    )

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform vec2 uSize;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec2 uOpacity;
      varying vec2 vWaterUv;`,
    )
    // Teinte : claire au bord, sombre au centre (distance au bord en mètres)
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 edgeDistance = min( vWaterUv, 1.0 - vWaterUv ) * uSize;
      float waterDepth = smoothstep( 0.0, ${EDGE_FADE.toFixed(2)}, min( edgeDistance.x, edgeDistance.y ) );
      diffuseColor.rgb *= mix( uShallow, uDeep, waterDepth );`,
    )
    // Deux lectures de la normal map qui défilent, combinées
    .replace(
      'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
      `vec3 mapA = texture2D( normalMap, vNormalMapUv + uTime * vec2( 0.021, 0.013 ) ).xyz * 2.0 - 1.0;
      vec3 mapB = texture2D( normalMap, vNormalMapUv.yx * 1.37 + vec2( 0.31, 0.57 ) - uTime * vec2( 0.012, 0.024 ) ).xyz * 2.0 - 1.0;
      vec3 mapN = normalize( vec3( mapA.xy + mapB.xy, mapA.z * mapB.z ) );`,
    )
    // Fresnel : plus on regarde de biais, plus l'eau est opaque
    .replace(
      '#include <opaque_fragment>',
      `float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
      float fresnel = pow( 1.0 - facing, 3.0 );
      diffuseColor.a = mix( mix( uOpacity.x, uOpacity.y, waterDepth ), 1.0, fresnel );
      #include <opaque_fragment>`,
    )
}

// Matériau d'une surface d'eau de width × length mètres, centrée en `at`
// (pour régler ses reflets selon l'éclairage autour)
export function useWaterMaterial(width: number, length: number, at: { x: number; z: number }, style: WaterStyle = 'clear') {
  const gl = useThree((state) => state.gl)
  const normalSource = useTexture(WATER_NORMAL_PATH)

  const material = useMemo(() => {
    const normalMap = tileTexture(normalSource, width / NORMAL_TILE_SIZE, length / NORMAL_TILE_SIZE, THREE.NoColorSpace)
    const water = new THREE.MeshPhongMaterial({
      color: '#ffffff',
      specular: new THREE.Color('#ffffff'),
      shininess: 90,
      normalMap,
      normalScale: new THREE.Vector2(NORMAL_STRENGTH, NORMAL_STRENGTH),
      envMap: getEnvironmentMap(gl),
      // Reflets mélangés à la couleur de l'eau, dans la proportion
      // `reflectivity` (réglée à chaque image)
      combine: THREE.MixOperation,
      reflectivity: 0,
      transparent: true,
      // Le fond et ses caustiques restent visibles à travers : l'eau ne
      // masque rien dans le tampon de profondeur
      depthWrite: false,
    })
    const size = new THREE.Vector2(width, length)
    water.onBeforeCompile = (shader) => patchWaterShader(shader, size, style)
    // Toutes les surfaces d'eau partagent le même shader (compilé une fois)
    water.customProgramCacheKey = () => 'water-surface-phong-v2'
    // Mesure de performance (outil de développement)
    if (perfFlag('nowater')) water.visible = false
    return water
  }, [gl, normalSource, width, length, style])

  const materialRef = useRef(material)
  useEffect(() => {
    materialRef.current = material
  }, [material])
  const { x, z } = at
  useFrame(({ clock }) => {
    timeUniform.value = clock.elapsedTime
    materialRef.current.reflectivity = WATER_ENV_INTENSITY * nearbyLightLevel(x, z)
  })

  useEffect(
    () => () => {
      material.normalMap?.dispose()
      material.dispose()
    },
    [material],
  )

  return material
}
