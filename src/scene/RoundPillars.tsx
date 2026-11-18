import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { FLOOR_Y } from './dimensions'
import { setCollider, removeCollider, type BoxCollider } from './colliders'
import { POOL_THEME, type SurfaceSkin } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { POOL_PILLAR_RADIUS, type PillarSpot } from './poolConfig'

// Piliers ronds du sol au plafond (poolrooms), habillés du carrelage.
// Un seul matériau et une seule géométrie pour tous les piliers d'une salle.

const RADIAL_SEGMENTS = 32

// Obstacle carré inscrit dans le cercle (les colliders sont des boîtes) :
// côté = rayon × √2. Le joueur, qui a lui-même un rayon, frôle ainsi la
// surface courbe sans buter contre des coins invisibles.
const COLLIDER_HALF_SIZE = POOL_PILLAR_RADIUS / Math.SQRT2

function pillarBox({ x, z }: PillarSpot): BoxCollider {
  return {
    minX: x - COLLIDER_HALF_SIZE,
    maxX: x + COLLIDER_HALF_SIZE,
    minZ: z - COLLIDER_HALF_SIZE,
    maxZ: z + COLLIDER_HALF_SIZE,
  }
}

// Emprise des piliers (carré circonscrit), pour que CeilingGrid ne place pas
// de dalle lumineuse au-dessus. À calculer une fois (constante de module).
export function pillarBlockers(pillars: PillarSpot[]): BoxCollider[] {
  return pillars.map(({ x, z }) => ({
    minX: x - POOL_PILLAR_RADIUS,
    maxX: x + POOL_PILLAR_RADIUS,
    minZ: z - POOL_PILLAR_RADIUS,
    maxZ: z + POOL_PILLAR_RADIUS,
  }))
}

type RoundPillarsProps = {
  id: string
  // Constante de module (les colliders sont recréés si la référence change)
  pillars: PillarSpot[]
  // Hauteur sous plafond de la salle
  height: number
  skin?: SurfaceSkin
  // Pied des piliers (par défaut le sol ; plus bas dans une salle inondée)
  baseY?: number
}

export function RoundPillars({ id, pillars, height, skin = POOL_THEME.wall, baseY = FLOOR_Y }: RoundPillarsProps) {
  const geometry = useMemo(
    () => new THREE.CylinderGeometry(POOL_PILLAR_RADIUS, POOL_PILLAR_RADIUS, height, RADIAL_SEGMENTS, 1, true),
    [height],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  // Le carrelage fait le tour du cylindre (UV de 0 à 1 sur la circonférence)
  // et monte sur toute sa hauteur
  const centerX = pillars.reduce((sum, p) => sum + p.x, 0) / Math.max(1, pillars.length)
  const centerZ = pillars.reduce((sum, p) => sum + p.z, 0) / Math.max(1, pillars.length)
  const material = useSkinMaterial(skin, 2 * Math.PI * POOL_PILLAR_RADIUS, height, { x: centerX, z: centerZ })

  useEffect(() => {
    const ids = pillars.map((pillar, i) => {
      const colliderId = `${id}-pillar-${i}`
      setCollider(colliderId, pillarBox(pillar))
      return colliderId
    })
    return () => ids.forEach(removeCollider)
  }, [id, pillars])

  return (
    <>
      {pillars.map(({ x, z }, i) => (
        <mesh key={i} geometry={geometry} material={material} position={[x, baseY + height / 2, z]} receiveShadow />
      ))}
    </>
  )
}
