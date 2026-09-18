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

type PlainTile = { x: number; z: number; dead: boolean }
type LightPanel = { x: number; z: number; state: LightPanelState }

function buildLayout(preset: CeilingLightingPreset) {
  // La colonne centrale doit tomber exactement sur x=0 pour que les dalles
  // lumineuses soient au milieu du couloir. On part du centre et on ajoute
  // des colonnes entières de chaque côté ; s'il reste un residu plus petit
  // qu'une dalle sur les bords, il n'est simplement pas carrelé (quadrillage
  // imparfait mais lumières bien centrées).
  const sideCols = Math.floor((ROOM_WIDTH - CEILING_TILE_SIZE) / 2 / CEILING_TILE_SIZE)
  const centerCol = sideCols
  const cols = sideCols * 2 + 1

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

    for (let col = 0; col < cols; col++) {
      const x = (col - centerCol) * CEILING_TILE_SIZE

      if (col === centerCol && lightIndex !== -1) {
        const state = preset.getState(lightIndex, lightRows.length)
        lightPanels.push({ x, z, state })
        if (state === 'off') plainTiles.push({ x, z, dead: true })
      } else {
        plainTiles.push({ x, z, dead: false })
      }
    }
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
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, tile.dead ? DEAD_PANEL_COLOR : TILE_COLOR)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [layout])

  const tileSize: [number, number] = [
    CEILING_TILE_SIZE - CEILING_TILE_GAP,
    layout.tileDepth - CEILING_TILE_GAP,
  ]

  return (
    <>
      <instancedMesh
        ref={tilesRef}
        args={[undefined, undefined, layout.plainTiles.length]}
        receiveShadow
      >
        <planeGeometry args={tileSize} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>

      {layout.lightPanels.map((panel, i) => (
        <CeilingLightPanel
          key={i}
          position={[panel.x, layout.ceilingY, panel.z]}
          size={tileSize}
          state={panel.state}
        />
      ))}
    </>
  )
}
