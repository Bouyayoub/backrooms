import { useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT, ROOM_WIDTH, CEILING_TILE_SIZE } from './dimensions'
import { CeilingLightPanel, type LightPanelState } from './CeilingLightPanel'
import { FULLY_LIT_SINGLE_FLICKER, type CeilingLightingPreset } from './ceilingPresets'
import { tileTexture } from './textureUtils'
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

type LightPanel = { x: number; z: number; state: LightPanelState }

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

function buildLayout(preset: CeilingLightingPreset, depth: number, centerZ: number) {
  const xs = buildAxisPositions(ROOM_WIDTH, -ROOM_WIDTH / 2)
  const zsLocal = buildAxisPositions(depth, -depth / 2)
  const totalLights = xs.length * zsLocal.length

  const lightPanels: LightPanel[] = []
  let lightIndex = 0
  zsLocal.forEach((zLocal) => {
    xs.forEach((x) => {
      const state = preset.getState(lightIndex, totalLights)
      lightIndex++
      lightPanels.push({ x, z: centerZ + zLocal, state })
    })
  })

  return { lightPanels, ceilingY: ROOM_HEIGHT / 2 }
}

type CeilingGridProps = {
  preset?: CeilingLightingPreset
  // Étendue de la zone couverte par cette grille — une zone = une grille,
  // pour pouvoir monter/démonter les lumières d'une salle indépendamment
  // des autres (voir zoneState).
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
    return new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.85,
      // Évite le scintillement (z-fighting) avec la face plafond de
      // RoomShell, exactement à la même hauteur plutôt que décalée.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  }, [ceilingColorMap, depth])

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

      {showLights &&
        layout.lightPanels.map((panel, i) => (
          <CeilingLightPanel
            key={i}
            position={[panel.x, layout.ceilingY, panel.z]}
            size={[LIGHT_PANEL_SIZE, LIGHT_PANEL_SIZE]}
            state={panel.state}
            zoneMinZ={centerZ - depth / 2}
            zoneMaxZ={centerZ + depth / 2}
          />
        ))}
    </>
  )
}
