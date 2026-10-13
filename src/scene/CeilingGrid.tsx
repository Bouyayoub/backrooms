import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT, ROOM_WIDTH, CEILING_TILE_SIZE } from './dimensions'
import { FULLY_LIT_SINGLE_FLICKER, type CeilingLightingPreset, type LightPanelState } from './ceilingPresets'
import { tileTexture } from './textureUtils'
import { registerLightSources, type LightSource } from './lightPanelRegistry'
import { useDebugFlag } from '../debug/debugFlags'

// La texture ceiling_color.jpg dessine déjà, à l'intérieur de l'image, le
// quadrillage de 2x2 "petites cases" (l'ancienne unité CEILING_TILE_SIZE) —
// une seule répétition de cette texture couvre donc le même espace que 4
// anciennes dalles, sans qu'on ait besoin de les construire une par une
// avec des InstancedMesh séparés : un simple plan texturé suffit.
const CEILING_IMAGE_SIZE = CEILING_TILE_SIZE * 2

// Taille du cadre lumineux : un seul petit carreau du quadrillage (donc la
// moitié de CEILING_IMAGE_SIZE, puisque l'image en contient 2x2), avec une
// légère marge pour ne pas chevaucher les lignes de grille voisines.
const LIGHT_PANEL_SIZE = CEILING_TILE_SIZE - 0.03

// Nombre de cadres lumineux par axe, dans chaque salle — indépendant de la
// taille de l'image du plafond (un essai précédent calait l'espacement sur
// cette taille, ce qui pouvait ne laisser la place que pour une seule
// lumière selon la taille de la salle). 3 par axe reproduit à peu près la
// densité de l'ancien plafond (avant la texture ceiling_color).
const LIGHTS_PER_AXIS = 3

// La source de lumière est légèrement abaissée sous la dalle : au ras du
// plafond, l'angle rasant fait que la lumière diffuse n'éclaire presque plus
// les dalles voisines, malgré la proximité.
const LIGHT_SOURCE_DROP = 0.2

// Une dalle collée à un mur (latéral, ou bord de zone en Z) décale sa
// source de lumière vers l'intérieur de la pièce, pour ne pas "brûler" le
// mur d'une tache trop vive. Bord de zone = vrai mur capé ou frontière
// partagée avec une autre zone (ex: le mur secret), peu importe.
const WALL_PROXIMITY = 0.8
const WALL_LIGHT_OFFSET = 0.35

// Les dalles n'éclairent plus elles-mêmes (voir CeilingLightPool) : ce sont
// de simples plaques qui brillent. MeshBasicMaterial ignore totalement les
// lumières — gratuit à dessiner, et la dalle garde le même éclat qu'elle
// soit près ou loin du joueur. toneMapped: false affiche la couleur telle
// quelle, sans l'atténuation du rendu, pour un vrai effet de néon.
const PANEL_GEOMETRY = new THREE.PlaneGeometry(LIGHT_PANEL_SIZE, LIGHT_PANEL_SIZE)
// Décalage de profondeur plus fort que celui du plan de plafond (-1) : à
// valeur égale, les deux restaient coplanaires et scintillaient entre eux.
const PANEL_DEPTH_OFFSET = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }
const litPanelMaterial = new THREE.MeshBasicMaterial({
  ...PANEL_DEPTH_OFFSET,
  color: '#f2e6b8',
  toneMapped: false,
})
const offPanelMaterial = new THREE.MeshBasicMaterial({ ...PANEL_DEPTH_OFFSET, color: '#2a271b' })

// Plan horizontal tourné vers le bas, commun à toutes les dalles.
const PANEL_ROTATION = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))
const PANEL_SCALE = new THREE.Vector3(1, 1, 1)

type LightPanel = { position: THREE.Vector3; state: LightPanelState }

// Replace une position sur le centre du petit carreau du quadrillage le
// plus proche. Les lignes du quadrillage sont alignées sur le coin du plan
// texturé (UV 0), donc tous les CEILING_TILE_SIZE à partir de originMin.
function snapToTileCenter(value: number, originMin: number): number {
  const index = Math.round((value - originMin) / CEILING_TILE_SIZE - 0.5)
  return originMin + (index + 0.5) * CEILING_TILE_SIZE
}

// Répartit LIGHTS_PER_AXIS positions, régulièrement espacées et centrées sur
// l'axe (avec une marge automatique par rapport aux murs), puis callées
// chacune sur le carreau du quadrillage le plus proche pour que le cadre
// lumineux tombe pile dedans plutôt qu'à cheval sur deux carreaux.
function buildAxisPositions(span: number, originMin: number): number[] {
  if (LIGHTS_PER_AXIS <= 1) return [snapToTileCenter(originMin + span / 2, originMin)]
  const spacing = span / LIGHTS_PER_AXIS
  const start = originMin + spacing / 2
  return Array.from({ length: LIGHTS_PER_AXIS }, (_, i) =>
    snapToTileCenter(start + i * spacing, originMin),
  )
}

// Décalage de la source vers l'intérieur si la dalle est trop près d'un bord.
function offsetFromEdges(value: number, min: number, max: number) {
  if (value < min + WALL_PROXIMITY) return WALL_LIGHT_OFFSET
  if (value > max - WALL_PROXIMITY) return -WALL_LIGHT_OFFSET
  return 0
}

function buildLayout(preset: CeilingLightingPreset, depth: number, centerZ: number) {
  const xs = buildAxisPositions(ROOM_WIDTH, -ROOM_WIDTH / 2)
  const zsLocal = buildAxisPositions(depth, -depth / 2)
  const totalLights = xs.length * zsLocal.length
  const ceilingY = ROOM_HEIGHT / 2
  const zoneMinZ = centerZ - depth / 2
  const zoneMaxZ = centerZ + depth / 2

  const panels: LightPanel[] = []
  const lightSources: LightSource[] = []
  let lightIndex = 0
  zsLocal.forEach((zLocal) => {
    xs.forEach((x) => {
      const state = preset.getState(lightIndex, totalLights)
      lightIndex++
      const z = centerZ + zLocal
      panels.push({ position: new THREE.Vector3(x, ceilingY, z), state })

      // Une dalle éteinte n'éclaire rien : pas de source de lumière.
      if (state === 'off') return
      lightSources.push({
        position: new THREE.Vector3(
          x + offsetFromEdges(x, -ROOM_WIDTH / 2, ROOM_WIDTH / 2),
          ceilingY - LIGHT_SOURCE_DROP,
          z + offsetFromEdges(z, zoneMinZ, zoneMaxZ),
        ),
        flicker: state === 'on-flicker',
      })
    })
  })

  return {
    litPanelPositions: panels.filter((panel) => panel.state !== 'off').map((panel) => panel.position),
    offPanelPositions: panels.filter((panel) => panel.state === 'off').map((panel) => panel.position),
    lightSources,
    ceilingY,
  }
}

// Toutes les dalles d'une même apparence en UN SEUL objet (InstancedMesh) :
// la carte graphique les dessine en un seul appel (draw call) au lieu d'un
// par dalle — important quand la carte comptera des centaines de dalles.
function PanelInstances({ positions, material }: { positions: THREE.Vector3[]; material: THREE.Material }) {
  const meshRef = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const matrix = new THREE.Matrix4()
    positions.forEach((position, i) => {
      matrix.compose(position, PANEL_ROTATION, PANEL_SCALE)
      mesh.setMatrixAt(i, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    // Englobe toutes les dalles : sans ça, Three.js jugerait la visibilité
    // de l'ensemble d'après une sphère calculée avant leur placement, et
    // pourrait tout masquer à tort quand la caméra s'en éloigne.
    mesh.computeBoundingSphere()
  }, [positions])

  if (positions.length === 0) return null
  return <instancedMesh ref={meshRef} args={[PANEL_GEOMETRY, material, positions.length]} />
}

type CeilingGridProps = {
  preset?: CeilingLightingPreset
  // Étendue de la zone couverte par cette grille — une zone = une grille,
  // chacune déclarant ses propres sources de lumière (voir lightPanelRegistry).
  depth: number
  centerZ: number
}

export function CeilingGrid({ preset = FULLY_LIT_SINGLE_FLICKER, depth, centerZ }: CeilingGridProps) {
  const showPlane = useDebugFlag('ceilingPlane')
  const showLights = useDebugFlag('ceilingLights')
  const ceilingColorMap = useTexture('/textures/ceiling/ceiling_color.jpg')
  const layout = useMemo(() => buildLayout(preset, depth, centerZ), [preset, depth, centerZ])

  const ceilingMaterial = useMemo(() => {
    const texture = tileTexture(ceilingColorMap, ROOM_WIDTH / CEILING_IMAGE_SIZE, depth / CEILING_IMAGE_SIZE)
    return new THREE.MeshLambertMaterial({
      map: texture,
      // Évite le scintillement (z-fighting) avec la face plafond de
      // RoomShell, exactement à la même hauteur plutôt que décalée.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  }, [ceilingColorMap, depth])

  // Déclare les sources de lumière de cette zone au pool de lumières (voir
  // CeilingLightPool), et les retire si la grille disparaît ou si
  // l'interrupteur de debug coupe les lumières.
  useEffect(() => {
    if (!showLights) return
    return registerLightSources(layout.lightSources)
  }, [layout, showLights])

  return (
    <>
      {showPlane && (
        <mesh
          position={[0, layout.ceilingY, centerZ]}
          rotation={[Math.PI / 2, 0, 0]}
          material={ceilingMaterial}
          receiveShadow
        >
          <planeGeometry args={[ROOM_WIDTH, depth]} />
        </mesh>
      )}

      {showLights && (
        <>
          <PanelInstances positions={layout.litPanelPositions} material={litPanelMaterial} />
          <PanelInstances positions={layout.offPanelPositions} material={offPanelMaterial} />
        </>
      )}
    </>
  )
}
