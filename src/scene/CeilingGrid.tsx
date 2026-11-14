import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { FLOOR_Y, ROOM_HEIGHT, CEILING_TILE_SIZE } from './dimensions'
import type { ZoneBounds } from './zoneConfig'
import type { BoxCollider } from './colliders'
import { FULLY_LIT_SINGLE_FLICKER, type CeilingLightingPreset, type LightPanelState } from './ceilingPresets'
import { registerLightSources, type LightSource } from './lightPanelRegistry'
import { useDebugFlag } from '../debug/debugFlags'
import type { SurfaceSkin } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'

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

// Espacement visé entre deux cadres lumineux : le nombre de cadres par axe
// suit la taille de la salle (3 pour une salle standard de 8, 6 pour le hub
// de 16), pour garder la même densité de lumière partout.
const LIGHT_SPACING = 8 / 3

// Un cadre ne doit pas tomber au-dessus d'un pilier (il serait caché dans
// le pilier, et sa lumière avec) : marge autour de l'obstacle.
const BLOCKER_MARGIN = 0.5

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
// lumières — gratuit à dessiner. toneMapped: false affiche la couleur telle
// quelle, sans l'atténuation du rendu, pour un vrai effet de néon.
//
// Une dalle ne brille que si le pool lui a attribué une vraie lumière (voir
// LightSource.glow) : sinon elle prend la couleur d'une dalle éteinte. Le
// changement passe par une couleur PAR INSTANCE (un tableau de couleurs
// envoyé à la carte graphique), pas par un changement de matériau : aucune
// recompilation de shader, donc aucun freeze.
const PANEL_GEOMETRY = new THREE.PlaneGeometry(LIGHT_PANEL_SIZE, LIGHT_PANEL_SIZE)
// Décalage de profondeur plus fort que celui du plan de plafond (-1) : à
// valeur égale, les deux restaient coplanaires et scintillaient entre eux.
const PANEL_DEPTH_OFFSET = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }
const PANEL_LIT_COLOR = new THREE.Color('#f2e6b8')
const PANEL_OFF_COLOR = new THREE.Color('#2a271b')
// Blanc : la couleur réelle de chaque dalle vient de sa couleur d'instance
// (multipliée par celle du matériau).
const litPanelMaterial = new THREE.MeshBasicMaterial({
  ...PANEL_DEPTH_OFFSET,
  color: '#ffffff',
  toneMapped: false,
})
const offPanelMaterial = new THREE.MeshBasicMaterial({ ...PANEL_DEPTH_OFFSET, color: PANEL_OFF_COLOR })
const panelColor = new THREE.Color()

// Plan horizontal tourné vers le bas, commun à toutes les dalles.
const PANEL_ROTATION = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))
const DEFAULT_PANEL_SCALE = new THREE.Vector3(1, 1, 1)

type LightPanel = { position: THREE.Vector3; state: LightPanelState; source: LightSource | null }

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
  const count = Math.max(1, Math.round(span / LIGHT_SPACING))
  const spacing = span / count
  const start = originMin + spacing / 2
  return Array.from({ length: count }, (_, i) =>
    snapToTileCenter(start + i * spacing, originMin),
  )
}

// Décalage de la source vers l'intérieur si la dalle est trop près d'un bord.
function offsetFromEdges(value: number, min: number, max: number) {
  if (value < min + WALL_PROXIMITY) return WALL_LIGHT_OFFSET
  if (value > max - WALL_PROXIMITY) return -WALL_LIGHT_OFFSET
  return 0
}

function isUnderBlocker(x: number, z: number, blockers: BoxCollider[]) {
  return blockers.some(
    (b) =>
      x > b.minX - BLOCKER_MARGIN &&
      x < b.maxX + BLOCKER_MARGIN &&
      z > b.minZ - BLOCKER_MARGIN &&
      z < b.maxZ + BLOCKER_MARGIN,
  )
}

function buildLayout(preset: CeilingLightingPreset, bounds: ZoneBounds, blockers: BoxCollider[], height: number) {
  const xs = buildAxisPositions(bounds.maxX - bounds.minX, bounds.minX)
  const zs = buildAxisPositions(bounds.maxZ - bounds.minZ, bounds.minZ)
  const totalLights = xs.length * zs.length
  const ceilingY = FLOOR_Y + height
  // Plafond plus haut que celui des backrooms : lumières qui portent plus
  // loin (voir LightSource.reach), abaissées d'autant sous la dalle.
  const reach = height / ROOM_HEIGHT

  const panels: LightPanel[] = []
  const lightSources: LightSource[] = []
  let lightIndex = 0
  zs.forEach((z) => {
    xs.forEach((x) => {
      const state = preset.getState(lightIndex, totalLights)
      lightIndex++
      if (isUnderBlocker(x, z, blockers)) return
      const position = new THREE.Vector3(x, ceilingY, z)

      // Une dalle éteinte n'éclaire rien : pas de source de lumière.
      if (state === 'off') {
        panels.push({ position, state, source: null })
        return
      }
      const source: LightSource = {
        position: new THREE.Vector3(
          x + offsetFromEdges(x, bounds.minX, bounds.maxX),
          ceilingY - LIGHT_SOURCE_DROP * reach,
          z + offsetFromEdges(z, bounds.minZ, bounds.maxZ),
        ),
        flicker: state === 'on-flicker',
        glow: 0,
        power: 1,
        reach,
      }
      lightSources.push(source)
      panels.push({ position, state, source })
    })
  })

  const litPanels = panels.filter((panel) => panel.source !== null)
  return {
    litPanelPositions: litPanels.map((panel) => panel.position),
    litPanelSources: litPanels.map((panel) => panel.source as LightSource),
    offPanelPositions: panels.filter((panel) => panel.source === null).map((panel) => panel.position),
    lightSources,
    ceilingY,
  }
}

// Toutes les dalles d'une même apparence en UN SEUL objet (InstancedMesh) :
// la carte graphique les dessine en un seul appel (draw call) au lieu d'un
// par dalle — important quand la carte comptera des centaines de dalles.
// Exporté pour d'autres éclairages au plafond, avec une forme différente via
// `scale` (ex: dalle étirée en tube).
export function PanelInstances({
  positions,
  material = litPanelMaterial,
  sources,
  scale = DEFAULT_PANEL_SCALE,
}: {
  positions: THREE.Vector3[]
  material?: THREE.Material
  // Dalles allumées seulement : la source de chaque instance, pour suivre
  // son éclat (glow) à chaque image.
  sources?: LightSource[]
  scale?: THREE.Vector3
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  // Dernier éclat envoyé à la carte graphique, par instance : on ne renvoie
  // le tableau de couleurs que s'il a changé.
  const lastGlow = useRef<Float32Array>(new Float32Array(0))

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const matrix = new THREE.Matrix4()
    positions.forEach((position, i) => {
      matrix.compose(position, PANEL_ROTATION, scale)
      mesh.setMatrixAt(i, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    // Couleurs d'instance créées dès le montage (toutes éteintes), avant la
    // compilation du shader par SceneWarmup : les ajouter plus tard
    // changerait le shader en pleine partie.
    if (sources) {
      positions.forEach((_, i) => mesh.setColorAt(i, PANEL_OFF_COLOR))
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      lastGlow.current = new Float32Array(positions.length)
    }
    // Englobe toutes les dalles : sans ça, Three.js jugerait la visibilité
    // de l'ensemble d'après une sphère calculée avant leur placement, et
    // pourrait tout masquer à tort quand la caméra s'en éloigne.
    mesh.computeBoundingSphere()
  }, [positions, sources, scale])

  useFrame(() => {
    const mesh = meshRef.current
    if (!mesh || !sources) return
    let changed = false
    sources.forEach((source, i) => {
      if (lastGlow.current[i] === source.glow) return
      lastGlow.current[i] = source.glow
      // Plafonné à 1 : une source poussée au-delà (néon du jumpscare)
      // éclaire plus fort, mais la dalle garde sa couleur de néon allumé.
      panelColor.lerpColors(PANEL_OFF_COLOR, PANEL_LIT_COLOR, Math.min(1, source.glow))
      mesh.setColorAt(i, panelColor)
      changed = true
    })
    if (changed && mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })

  if (positions.length === 0) return null
  return <instancedMesh ref={meshRef} args={[PANEL_GEOMETRY, material, positions.length]} />
}

type CeilingGridProps = {
  preset?: CeilingLightingPreset
  // Étendue de la zone couverte par cette grille — une zone = une grille,
  // chacune déclarant ses propres sources de lumière (voir lightPanelRegistry).
  bounds: ZoneBounds
  // Obstacles qui montent jusqu'au plafond (piliers) : pas de cadre au-dessus.
  blockers?: BoxCollider[]
  // false : plafond texturé seul, l'éclairage est fourni par un autre
  // composant (ex: les néons de l'énigme 8).
  withLights?: boolean
  // Alimentation de toutes les lumières de la salle (voir LightSource.power),
  // lue à chaque frame : salle éteinte (0), clignotante... Absent = toujours 1.
  getPower?: () => number
  // Texture du plafond si ce n'est pas celui des backrooms (voir
  // RoomTheme.ceiling). Les cadres lumineux restent les mêmes.
  skin?: SurfaceSkin
  // Hauteur sous plafond de la salle (même valeur que son RoomShell).
  height?: number
}

// Évite le scintillement (z-fighting) avec la face plafond de RoomShell,
// exactement à la même hauteur plutôt que décalée.
const CEILING_PLANE_OFFSET = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }

// Plafond des backrooms : une répétition de l'image couvre 2 × 2 petites cases
const BACKROOMS_CEILING: SurfaceSkin = { texture: '/textures/ceiling/ceiling_color.jpg', tileSize: CEILING_IMAGE_SIZE }

const NO_BLOCKERS: BoxCollider[] = []

export function CeilingGrid({
  preset = FULLY_LIT_SINGLE_FLICKER,
  bounds,
  blockers = NO_BLOCKERS,
  withLights = true,
  getPower,
  skin = BACKROOMS_CEILING,
  height = ROOM_HEIGHT,
}: CeilingGridProps) {
  const showPlane = useDebugFlag('ceilingPlane')
  const showLights = useDebugFlag('ceilingLights') && withLights
  const layout = useMemo(() => buildLayout(preset, bounds, blockers, height), [preset, bounds, blockers, height])
  const width = bounds.maxX - bounds.minX
  const depth = bounds.maxZ - bounds.minZ

  const ceilingMaterial = useSkinMaterial(
    skin,
    width,
    depth,
    { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 },
    CEILING_PLANE_OFFSET,
  )

  // Déclare les sources de lumière de cette zone au pool de lumières (voir
  // CeilingLightPool), et les retire si la grille disparaît ou si
  // l'interrupteur de debug coupe les lumières.
  useEffect(() => {
    if (!showLights) return
    return registerLightSources(layout.lightSources)
  }, [layout, showLights])

  // Sources gardées dans une ref pour être modifiées chaque frame hors du
  // rendu React (alimentation pilotée par getPower).
  const sourcesRef = useRef<LightSource[]>([])
  useEffect(() => {
    sourcesRef.current = layout.lightSources
  }, [layout])

  useFrame(() => {
    if (!getPower) return
    const power = getPower()
    sourcesRef.current.forEach((source) => {
      source.power = power
    })
  })

  return (
    <>
      {showPlane && (
        <mesh
          position={[(bounds.minX + bounds.maxX) / 2, layout.ceilingY, (bounds.minZ + bounds.maxZ) / 2]}
          rotation={[Math.PI / 2, 0, 0]}
          material={ceilingMaterial}
          receiveShadow
        >
          <planeGeometry args={[width, depth]} />
        </mesh>
      )}

      {showLights && (
        <>
          <PanelInstances
            positions={layout.litPanelPositions}
            sources={layout.litPanelSources}
            material={litPanelMaterial}
          />
          <PanelInstances positions={layout.offPanelPositions} material={offPanelMaterial} />
        </>
      )}
    </>
  )
}
