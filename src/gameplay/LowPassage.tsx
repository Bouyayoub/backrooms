import { useEffect } from 'react'
import * as THREE from 'three'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { setOverheadCollider, removeOverheadCollider } from '../scene/colliders'
import type { SurfaceSkin } from '../scene/roomThemes'
import { useSkinMaterial } from '../scene/skinMaterial'

const FLOOR_Y = -ROOM_HEIGHT / 2

// Grande surface, donc Lambert (voir règles d'éclairage)
const ceilingMaterial = new THREE.MeshLambertMaterial({ color: '#5e5d58' })

type LowPassageProps = {
  id: string
  // Étendue du passage : de minX à maxX (il traverse un mur "est/ouest"),
  // centré sur z.
  minX: number
  maxX: number
  z: number
  width: number
  // Hauteur libre sous le plafond, depuis le sol
  height: number
  // Habillage du plafond (absent = gris uni)
  skin?: SurfaceSkin
}

function SkinnedCeiling({ skin, length, width }: { skin: SurfaceSkin; length: number; width: number }) {
  const material = useSkinMaterial(skin, length, width)
  return <primitive object={material} attach="material" />
}

// Passage au plafond abaissé (conduit, couloir bas) : un plafond à
// `height` du sol, et un obstacle en hauteur au même niveau. Un joueur dont
// la tête dépasse ne peut pas y entrer ; s'il est trop haut pour se tenir
// debout dessous, il y reste accroupi (voir PlayerController). Les murs
// pleins au-dessus des deux bouches (WallLintel, ou le linteau d'une porte)
// sont posés par le composant appelant.
export function LowPassage({ id, minX, maxX, z, width, height, skin }: LowPassageProps) {
  const ceilingY = FLOOR_Y + height

  useEffect(() => {
    setOverheadCollider(id, {
      minX,
      maxX,
      minZ: z - width / 2,
      maxZ: z + width / 2,
      minY: ceilingY,
    })
    return () => removeOverheadCollider(id)
  }, [id, minX, maxX, z, width, ceilingY])

  return (
    <mesh
      position={[(minX + maxX) / 2, ceilingY, z]}
      rotation={[Math.PI / 2, 0, 0]}
      material={skin ? undefined : ceilingMaterial}
    >
      <planeGeometry args={[maxX - minX, width]} />
      {skin && <SkinnedCeiling skin={skin} length={maxX - minX} width={width} />}
    </mesh>
  )
}
