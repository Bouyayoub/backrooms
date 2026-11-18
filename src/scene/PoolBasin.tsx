import { useEffect, useMemo } from 'react'
import { setCollider, removeCollider } from './colliders'
import { setGroundSurface, removeGroundSurface } from './ground'
import { POOL_THEME } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { useWaterMaterial } from './waterMaterial'
import { setWaterVolume, removeWaterVolume } from './water'
import { useCausticsMaterial } from './causticsMaterial'
import { BASIN_BOTTOM_Y, WATER_Y, type PoolBasinDef } from './poolConfig'
import { FLOOR_Y } from './dimensions'
import type { ZoneBounds } from './zoneConfig'

// Un bassin creusé dans le sol d'une salle des poolrooms : parois et fond
// carrelés, eau (voir waterMaterial) et caustiques (voir causticsMaterial).
// Le trou dans le sol est fait par la salle elle-même (RoomShell
// `floorHoles`, mêmes limites). Non accessible : toute son emprise est un
// obstacle, que la caméra ignore (elle peut passer au-dessus de l'eau).

// Un plan regarde +Z par défaut : rotation pour que chaque paroi regarde
// l'intérieur du bassin (mêmes conventions que les murs de RoomShell)
type Side = 'minX' | 'maxX' | 'minZ' | 'maxZ'
const SIDES: Side[] = ['minX', 'maxX', 'minZ', 'maxZ']

function wallPlacement(side: Side, b: ZoneBounds, y: number) {
  const cx = (b.minX + b.maxX) / 2
  const cz = (b.minZ + b.maxZ) / 2
  switch (side) {
    case 'minZ':
      return { position: [cx, y, b.minZ] as const, rotationY: 0, length: b.maxX - b.minX }
    case 'maxZ':
      return { position: [cx, y, b.maxZ] as const, rotationY: Math.PI, length: b.maxX - b.minX }
    case 'minX':
      return { position: [b.minX, y, cz] as const, rotationY: Math.PI / 2, length: b.maxZ - b.minZ }
    case 'maxX':
      return { position: [b.maxX, y, cz] as const, rotationY: -Math.PI / 2, length: b.maxZ - b.minZ }
  }
}

// Nombre de subdivisions de la surface de l'eau (une tous les ~30 cm) :
// assez de sommets pour que les petites vagues ondulent
const WATER_SEGMENT_SIZE = 0.3
function BasinWall({ side, bounds, center, depth }: { side: Side; bounds: ZoneBounds; center: { x: number; z: number }; depth: number }) {
  const { position, rotationY, length } = wallPlacement(side, bounds, FLOOR_Y - depth / 2)
  const material = useSkinMaterial(POOL_THEME.wall, length, depth, center)
  return (
    <mesh position={position} rotation={[0, rotationY, 0]} material={material} receiveShadow>
      <planeGeometry args={[length, depth]} />
    </mesh>
  )
}

export function PoolBasin({
  id,
  bounds,
  water = true,
  enterable = false,
  bottomY = BASIN_BOTTOM_Y,
  waterY = WATER_Y,
  waterStyle = 'clear',
  registerWater = false,
}: PoolBasinDef) {
  const depth = FLOOR_Y - bottomY
  // Hauteur des caustiques sur les parois : du fond jusqu'à l'eau
  const underwaterHeight = waterY - bottomY
  const width = bounds.maxX - bounds.minX
  const length = bounds.maxZ - bounds.minZ
  const center = useMemo(() => ({ x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }), [bounds])

  const bottomMaterial = useSkinMaterial(POOL_THEME.floor, width, length, center)
  const waterMaterial = useWaterMaterial(width, length, center, waterStyle)
  const causticsMaterial = useCausticsMaterial(center)

  useEffect(() => {
    const colliderId = `${id}-basin`
    if (!enterable) setCollider(colliderId, { ...bounds, blocksCamera: false })
    // Le fond porte le joueur (le sol de la salle est percé au-dessus)
    setGroundSurface(colliderId, { bounds, y: bottomY })
    if (water && registerWater) setWaterVolume(colliderId, bounds, waterY)
    return () => {
      removeCollider(colliderId)
      removeGroundSurface(colliderId)
      removeWaterVolume(colliderId)
    }
  }, [id, bounds, enterable, bottomY, water, waterY, registerWater])

  const waterSegmentsX = Math.ceil(width / WATER_SEGMENT_SIZE)
  const waterSegmentsZ = Math.ceil(length / WATER_SEGMENT_SIZE)

  return (
    <>
      {/* Fond */}
      <mesh position={[center.x, bottomY, center.z]} rotation={[-Math.PI / 2, 0, 0]} material={bottomMaterial} receiveShadow>
        <planeGeometry args={[width, length]} />
      </mesh>
      {SIDES.map((side) => (
        <BasinWall key={side} side={side} bounds={bounds} center={center} depth={depth} />
      ))}

      {/* Caustiques sur le fond et la partie immergée des parois, dessinées
          avant l'eau (renderOrder) qui passe ensuite par-dessus */}
      {water && (
        <>
      <mesh position={[center.x, bottomY, center.z]} rotation={[-Math.PI / 2, 0, 0]} material={causticsMaterial} renderOrder={1}>
        <planeGeometry args={[width, length]} />
      </mesh>
      {SIDES.map((side) => {
        const { position, rotationY, length: wallLength } = wallPlacement(side, bounds, bottomY + underwaterHeight / 2)
        return (
          <mesh key={`caustics-${side}`} position={position} rotation={[0, rotationY, 0]} material={causticsMaterial} renderOrder={1}>
            <planeGeometry args={[wallLength, underwaterHeight]} />
          </mesh>
        )
      })}

      {/* Surface de l'eau */}
      <mesh position={[center.x, waterY, center.z]} rotation={[-Math.PI / 2, 0, 0]} material={waterMaterial} renderOrder={2}>
        <planeGeometry args={[width, length, waterSegmentsX, waterSegmentsZ]} />
      </mesh>
        </>
      )}
    </>
  )
}
