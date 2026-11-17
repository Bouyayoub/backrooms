import { perfFlag } from '../debug/perfFlags'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { tileTexture } from './textureUtils'
import type { SurfaceSkin } from './roomThemes'
import { getLightSources } from './lightPanelRegistry'

// Matériau d'une surface habillée par un SurfaceSkin (mur, sol, plafond,
// linteau...), sa texture répétée tous les skin.tileSize mètres sur une
// surface de width × height.
//
// - Sans `pbr` (backrooms) : MeshLambertMaterial mat, comme avant (moins
//   coûteux, et le mur secret doit rester identique aux autres murs).
// - Avec `pbr` (métal de l'ascenseur, textures ambientCG) :
//   MeshStandardMaterial avec relief (normal map), rugosité, métallisation
//   et des reflets. Un métal ne montre presque que ce qu'il reflète : sans
//   environnement à refléter, il paraît terne et sombre (le rendu "fade").
//   L'environnement est une pièce neutre générée par Three.js
//   (RoomEnvironment), calculée une seule fois et donnée seulement à ces
//   matériaux (le reste de la scène n'est pas touché).

// Force des reflets : l'environnement est une pièce claire, bien plus
// lumineuse que les backrooms
const ENV_INTENSITY = 0.1

// Les reflets ne viennent pas d'une vraie lumière : sans précaution, le
// métal brillerait même dans le noir (on le verrait de loin, dans le
// brouillard, alors que les murs autour sont noirs). Leur force suit donc
// l'éclairage réel autour de la surface : l'éclat (glow) des lumières du
// pool à moins de REFLECTION_LIGHT_RANGE mètres, atténué avec la distance.
const REFLECTION_LIGHT_RANGE = 5

export function nearbyLightLevel(x: number, z: number) {
  let level = 0
  getLightSources().forEach((source) => {
    if (source.glow <= 0) return
    const distance = Math.hypot(source.position.x - x, source.position.z - z)
    if (distance >= REFLECTION_LIGHT_RANGE) return
    level = Math.max(level, Math.min(1, source.glow) * (1 - distance / REFLECTION_LIGHT_RANGE))
  })
  return level
}

let environmentMap: THREE.Texture | null = null

// Préfiltrée (PMREM) pour des reflets plus ou moins flous selon la rugosité
export function getEnvironmentMap(gl: THREE.WebGLRenderer) {
  if (!environmentMap) {
    const generator = new THREE.PMREMGenerator(gl)
    environmentMap = generator.fromScene(new RoomEnvironment(), 0.04).texture
    generator.dispose()
  }
  return environmentMap
}

function skinPaths(skin: SurfaceSkin) {
  const { pbr } = skin
  return [skin.texture, ...(pbr ? [pbr.normal, pbr.roughness, ...(pbr.metalness ? [pbr.metalness] : [])] : [])]
}

// Options propres à une surface (ex. polygonOffset du plafond)
type ExtraParameters = Pick<THREE.MaterialParameters, 'polygonOffset' | 'polygonOffsetFactor' | 'polygonOffsetUnits'>

// `at` : position (au sol) de la surface, pour régler ses reflets selon
// l'éclairage autour (surfaces métal seulement)
// `offset` : décalage du motif, en mètres (u le long de la surface, v en
// hauteur), pour raccorder ses joints à ceux d'une surface voisine (morceaux
// d'un même mur séparés par une ouverture, linteau, arche)
export function useSkinMaterial(
  skin: SurfaceSkin,
  width: number,
  height: number,
  at?: { x: number; z: number },
  extra?: ExtraParameters,
  offset?: { u: number; v: number },
) {
  const gl = useThree((state) => state.gl)
  const maps = useTexture(skinPaths(skin))
  const followsLight = at !== undefined

  const offsetU = offset?.u ?? 0
  const offsetV = offset?.v ?? 0

  const material = useMemo(() => {
    const repeatX = width / skin.tileSize
    const repeatY = height / skin.tileSize
    // Coordonnée de texture = uv × répétition + décalage (en nombre d'images)
    const shift = (texture: THREE.Texture) => {
      texture.offset.set(offsetU / skin.tileSize, offsetV / skin.tileSize)
      return texture
    }
    const map = shift(tileTexture(maps[0], repeatX, repeatY))
    const color = skin.tint ?? '#ffffff'
    if (!skin.pbr || perfFlag('lambert')) return new THREE.MeshLambertMaterial({ map, color, ...extra })

    const data = (texture: THREE.Texture) => shift(tileTexture(texture, repeatX, repeatY, THREE.NoColorSpace))
    // Céramique (carrelage des poolrooms) : Phong plutôt que Standard. Rendu
    // presque identique (relief, brillance, reflets) pour un calcul bien
    // plus léger : ces surfaces couvrent tout l'écran, sous 10 lumières
    // (mesuré : ~30 → ~40 images/s dans A1 en 1920×1080)
    if (skin.pbr.nonMetal) {
      return new THREE.MeshPhongMaterial({
        map,
        color,
        normalMap: data(maps[1]),
        specular: new THREE.Color('#2a2a2a'),
        shininess: 40,
        // Reflets de la pièce d'environnement, de force CONSTANTE (à 1, tout
        // le carrelage paraît surexposé). Pas réglée selon l'éclairage
        // autour comme le métal : chaque bloc la mesurait en un point
        // différent, et deux blocs voisins prenaient deux teintes
        envMap: getEnvironmentMap(gl),
        envMapIntensity: ENV_INTENSITY,
        reflectivity: 0.15,
        ...extra,
      })
    }
    return new THREE.MeshStandardMaterial({
      map,
      color,
      normalMap: data(maps[1]),
      roughnessMap: data(maps[2]),
      roughness: 1,
      // Carte de métallisation seulement si elle varie (tôle du sol) ;
      // sinon métal partout, ou pas du tout (céramique)
      metalnessMap: skin.pbr.metalness ? data(maps[3]) : null,
      metalness: skin.pbr.nonMetal ? 0 : 1,
      envMap: getEnvironmentMap(gl),
      // Réglé à chaque frame (voir plus bas) : éteint jusqu'à la première
      envMapIntensity: followsLight ? 0 : ENV_INTENSITY,
      ...extra,
    })
  }, [gl, maps, skin, width, height, extra, followsLight, offsetU, offsetV])

  // Modifié uniquement via la ref (dans useFrame), comme le veut le linter
  const materialRef = useRef(material)
  useEffect(() => {
    materialRef.current = material
  }, [material])
  const atX = at?.x
  const atZ = at?.z
  useFrame(() => {
    if (!skin.pbr || skin.pbr.nonMetal || atX === undefined || atZ === undefined) return
    ;(materialRef.current as THREE.MeshStandardMaterial).envMapIntensity = ENV_INTENSITY * nearbyLightLevel(atX, atZ)
  })

  useEffect(
    () => () => {
      const standard = material as THREE.MeshStandardMaterial
      ;[standard.map, standard.normalMap, standard.roughnessMap, standard.metalnessMap].forEach((texture) => texture?.dispose())
      material.dispose()
    },
    [material],
  )

  return material
}
