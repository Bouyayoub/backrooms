import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  CEILING_TILE_GAP,
  CEILING_TILE_SIZE,
  ROOM_DEPTH,
  ROOM_HEIGHT,
  ROOM_WIDTH,
} from './dimensions'
import { CeilingLightPanel, type LightPanelState } from './CeilingLightPanel'
import { FULLY_LIT_SINGLE_FLICKER, type CeilingLightingPreset } from './ceilingPresets'

const TILE_COLOR = new THREE.Color('#93863f')
const DEAD_PANEL_COLOR = new THREE.Color('#3a3626')

// En dessous de cette largeur, une colonne de bord serait un fil trop fin
// pour valoir la peine d'être carrelée.
const MIN_EDGE_COLUMN_WIDTH = 0.02

type ColumnDef = { x: number; width: number }
type PlainTile = { x: number; z: number; width: number; dead: boolean }
type LightPanel = { x: number; z: number; state: LightPanelState }

// Construit les colonnes de gauche à droite, en partant du centre (x=0)
// et en ajoutant des colonnes entières de chaque côté. S'il reste un
// résidu plus petit qu'une dalle sur les bords, on ajoute une colonne
// "partielle" à cette largeur plutôt que de laisser une bande non carrelée.
function buildColumns(): { columns: ColumnDef[]; centerColIndex: number } {
  const sideSpan = (ROOM_WIDTH - CEILING_TILE_SIZE) / 2
  const sideCols = Math.floor(sideSpan / CEILING_TILE_SIZE)
  const edgeWidth = sideSpan - sideCols * CEILING_TILE_SIZE
  const hasEdgeColumns = edgeWidth > MIN_EDGE_COLUMN_WIDTH

  const columns: ColumnDef[] = []

  if (hasEdgeColumns) {
    columns.push({ x: -ROOM_WIDTH / 2 + edgeWidth / 2, width: edgeWidth })
  }
  for (let k = sideCols; k >= 1; k--) {
    columns.push({ x: -k * CEILING_TILE_SIZE, width: CEILING_TILE_SIZE })
  }
  const centerColIndex = columns.length
  columns.push({ x: 0, width: CEILING_TILE_SIZE })
  for (let k = 1; k <= sideCols; k++) {
    columns.push({ x: k * CEILING_TILE_SIZE, width: CEILING_TILE_SIZE })
  }
  if (hasEdgeColumns) {
    columns.push({ x: ROOM_WIDTH / 2 - edgeWidth / 2, width: edgeWidth })
  }

  return { columns, centerColIndex }
}

function buildLayout(preset: CeilingLightingPreset) {
  const { columns, centerColIndex } = buildColumns()

  const rows = Math.max(1, Math.round(ROOM_DEPTH / CEILING_TILE_SIZE))
  const tileDepth = ROOM_DEPTH / rows
  const ceilingY = ROOM_HEIGHT / 2 - 0.01
  const lightPhase = Math.floor(preset.lightEveryRows / 2)

  const lightRows: number[] = []
  for (let row = 0; row < rows; row++) {
    if (row % preset.lightEveryRows === lightPhase) lightRows.push(row)
  }

  const plainTiles: PlainTile[] = []
  const lightPanels: LightPanel[] = []

  for (let row = 0; row < rows; row++) {
    const z = -ROOM_DEPTH / 2 + tileDepth * (row + 0.5)
    const lightIndex = lightRows.indexOf(row)

    columns.forEach((col, colIndex) => {
      if (colIndex === centerColIndex && lightIndex !== -1) {
        const state = preset.getState(lightIndex, lightRows.length)
        lightPanels.push({ x: col.x, z, state })
        if (state === 'off') plainTiles.push({ x: col.x, z, width: col.width, dead: true })
      } else {
        plainTiles.push({ x: col.x, z, width: col.width, dead: false })
      }
    })
  }

  return { plainTiles, lightPanels, tileDepth, ceilingY }
}

type CeilingGridProps = {
  preset?: CeilingLightingPreset
}

export function CeilingGrid({ preset = FULLY_LIT_SINGLE_FLICKER }: CeilingGridProps) {
  const tilesRef = useRef<THREE.InstancedMesh>(null)
  const layout = useMemo(() => buildLayout(preset), [preset])

  useLayoutEffect(() => {
    const mesh = tilesRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    layout.plainTiles.forEach((tile, i) => {
      dummy.position.set(tile.x, layout.ceilingY, tile.z)
      dummy.rotation.set(Math.PI / 2, 0, 0)
      dummy.scale.set(
        Math.max(0, tile.width - CEILING_TILE_GAP),
        Math.max(0, layout.tileDepth - CEILING_TILE_GAP),
        1,
      )
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, tile.dead ? DEAD_PANEL_COLOR : TILE_COLOR)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [layout])

  const lightPanelSize: [number, number] = [
    CEILING_TILE_SIZE - CEILING_TILE_GAP,
    layout.tileDepth - CEILING_TILE_GAP,
  ]

  return (
    <>
      {/* Géométrie unitaire (1x1) : chaque instance obtient sa propre taille
          via sa matrice d'échelle, ce qui permet aux colonnes de bord
          partielles de partager le même InstancedMesh que les dalles pleines. */}
      <instancedMesh
        ref={tilesRef}
        args={[undefined, undefined, layout.plainTiles.length]}
        receiveShadow
      >
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>

      {layout.lightPanels.map((panel, i) => (
        <CeilingLightPanel
          key={i}
          position={[panel.x, layout.ceilingY, panel.z]}
          size={lightPanelSize}
          state={panel.state}
        />
      ))}
    </>
  )
}
