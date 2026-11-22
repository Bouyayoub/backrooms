import * as THREE from 'three'
import { useEffect, useMemo } from 'react'
import { setGroundSurface, removeGroundSurface } from './ground'
import { buildTiledBoxes, type TiledBox } from './tiledGeometry'
import { POOL_THEME, type SurfaceSkin } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import type { ZoneBounds } from './zoneConfig'

// ESCALIER CARRELÉ (poolrooms) : des marches pleines, du bas de l'escalier
// jusqu'à leur dessus. Pour les déplacements, c'est une rampe (voir ground) :
// le joueur monte et descend en douceur, les marches ne sont que le dessin.

export type TileStairsDef = {
  id: string
  // Emprise au sol de l'escalier
  bounds: ZoneBounds
  // Sens de la montée : axe, et bout le plus haut ('min' ou 'max' de l'axe)
  axis: 'x' | 'z'
  highEnd: 'min' | 'max'
  // Hauteur du dessus de la marche la plus haute, et du sol en bas
  topY: number
  bottomY: number
  steps: number
}

// Boîtes des marches : la marche i (0 = la plus haute) occupe sa tranche de
// l'axe et monte jusqu'à sa hauteur
function stepBoxes({ bounds, axis, highEnd, topY, bottomY, steps }: TileStairsDef): TiledBox[] {
  const start = axis === 'x' ? bounds.minX : bounds.minZ
  const span = (axis === 'x' ? bounds.maxX : bounds.maxZ) - start
  const rise = (topY - bottomY) / steps
  return Array.from({ length: steps }, (_, i) => {
    // Tranche i depuis le bout haut
    const near = highEnd === 'min' ? start + (span * i) / steps : start + span - (span * (i + 1)) / steps
    const far = near + span / steps
    const top = topY - rise * i
    return axis === 'x'
      ? { minX: near, maxX: far, minY: bottomY, maxY: top, minZ: bounds.minZ, maxZ: bounds.maxZ }
      : { minX: bounds.minX, maxX: bounds.maxX, minY: bottomY, maxY: top, minZ: near, maxZ: far }
  })
}

// `lightAt` : point dont l'éclairage règle les reflets du carrelage ; à
// donner quand l'escalier touche d'autres blocs carrelés, pour qu'ils aient
// le même rendu (sinon l'escalier peut paraître noir à côté d'eux, vu de loin)
// `glow` : faible lueur propre (escalier sans plafonnier, ex. le tunnel de
// la salle F), sinon il serait tout noir
export function TileStairs({
  def,
  skin = POOL_THEME.floor,
  lightAt,
  glow,
}: {
  def: TileStairsDef
  skin?: SurfaceSkin
  lightAt?: { x: number; z: number }
  glow?: string
}) {
  const { id, bounds, axis, highEnd, topY, bottomY } = def
  const geometry = useMemo(() => buildTiledBoxes(stepBoxes(def)), [def])
  useEffect(() => () => geometry.dispose(), [geometry])
  const center = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }
  // UV en mètres (voir tiledGeometry)
  const baseMaterial = useSkinMaterial(skin, 1, 1, lightAt ?? center)
  const material = useMemo(() => {
    if (!glow) return baseMaterial
    const glowing = baseMaterial.clone() as THREE.MeshLambertMaterial
    glowing.emissive = new THREE.Color(glow)
    glowing.emissiveMap = glowing.map
    return glowing
  }, [baseMaterial, glow])
  useEffect(() => () => {
    if (material !== baseMaterial) material.dispose()
  }, [material, baseMaterial])

  useEffect(() => {
    // La rampe : de topY au bout haut à bottomY au bout bas (une rampe donne
    // sa hauteur au bord min de l'axe, puis au bord max)
    const minY = highEnd === 'min' ? topY : bottomY
    const maxY = highEnd === 'min' ? bottomY : topY
    setGroundSurface(id, { bounds, y: minY, ramp: { axis, toY: maxY } })
    return () => removeGroundSurface(id)
  }, [id, bounds, axis, highEnd, topY, bottomY])

  return <mesh geometry={geometry} material={material} receiveShadow />
}
