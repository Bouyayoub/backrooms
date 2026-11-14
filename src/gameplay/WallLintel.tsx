import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { FLOOR_Y, ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { setOverheadCollider, removeOverheadCollider } from '../scene/colliders'
import { BACKROOMS_THEME, type SurfaceSkin } from '../scene/roomThemes'
import { useSkinMaterial } from '../scene/skinMaterial'

// Dessous du linteau : même couleur unie que les rebords du mur du sas
// (DividerWall) ; les deux faces vues depuis les salles portent le papier peint.
const edgeMaterial = new THREE.MeshLambertMaterial({ color: '#7a6b45' })

type WallLintelProps = {
  id: string
  // Centre de l'ouverture, sur la frontière entre les deux salles. Par
  // défaut, le mur est perpendiculaire à l'axe X (mur "est/ouest", plan
  // x = constante) ; `alongX` : mur perpendiculaire à Z (plan z = constante,
  // l'ouverture s'étend en X).
  x: number
  z: number
  width: number
  // Hauteur (monde) du bas du linteau : le haut de l'ouverture.
  bottomY: number
  alongX?: boolean
  // Habillage de chaque face vue depuis une salle, si elle ne donne pas sur
  // les backrooms : `positive` = face tournée vers +X (ou +Z avec alongX),
  // `negative` = l'autre. Papier peint des backrooms par défaut.
  positiveSkin?: SurfaceSkin
  negativeSkin?: SurfaceSkin
  // Point dont chaque face suit l'éclairage pour ses reflets (surfaces PBR,
  // voir skinMaterial) : le centre de sa salle, comme les murs de celle-ci.
  // Par défaut, le linteau lui-même.
  positiveLightAt?: { x: number; z: number }
  negativeLightAt?: { x: number; z: number }
  // Hauteur sous plafond de la plus haute des deux salles : le linteau monte
  // jusqu'à son plafond (ROOM_HEIGHT par défaut).
  roomHeight?: number
}

// Le morceau de mur épais au-dessus d'une ouverture (porte, conduit) qui
// n'occupe pas toute la hauteur de la salle. Obstacle en hauteur : on passe
// dessous si la tête ne dépasse pas bottomY.
export function WallLintel({
  id,
  x,
  z,
  width,
  bottomY,
  alongX = false,
  positiveSkin = BACKROOMS_THEME.wall,
  negativeSkin = BACKROOMS_THEME.wall,
  positiveLightAt,
  negativeLightAt,
  roomHeight = ROOM_HEIGHT,
}: WallLintelProps) {
  // Dépasse très légèrement du plafond pour ne pas lui être coplanaire.
  const topY = FLOOR_Y + roomHeight + 0.05
  const height = topY - bottomY

  // Ordre des faces de BoxGeometry : +x, -x, +y, -y, +z, -z. Les deux
  // faces vues depuis les salles portent l'habillage de leur salle.
  const positive = useSkinMaterial(positiveSkin, width, height, positiveLightAt ?? { x, z })
  const negative = useSkinMaterial(negativeSkin, width, height, negativeLightAt ?? { x, z })
  const materials = useMemo(
    () =>
      alongX
        ? [edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, positive, negative]
        : [positive, negative, edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial],
    [positive, negative, alongX],
  )

  const sizeX = alongX ? width : WALL_THICKNESS
  const sizeZ = alongX ? WALL_THICKNESS : width

  useEffect(() => {
    setOverheadCollider(id, {
      minX: x - sizeX / 2,
      maxX: x + sizeX / 2,
      minZ: z - sizeZ / 2,
      maxZ: z + sizeZ / 2,
      minY: bottomY,
    })
    return () => removeOverheadCollider(id)
  }, [id, x, z, sizeX, sizeZ, bottomY])

  return (
    <mesh position={[x, bottomY + height / 2, z]} material={materials} receiveShadow>
      <boxGeometry args={[sizeX, height, sizeZ]} />
    </mesh>
  )
}
