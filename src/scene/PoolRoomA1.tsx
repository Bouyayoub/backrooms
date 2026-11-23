import { useEffect, useMemo } from 'react'
import { FLOOR_Y, WALL_THICKNESS } from './dimensions'
import { getZoneBounds, type ZoneBounds } from './zoneConfig'
import { BASIN_BOTTOM_Y, MINUS1_SIDE_ARCH, type PoolBasinDef } from './poolConfig'
import { PoolBasin } from './PoolBasin'
import { CurvedWalkway, sampleWalkway, type CurvedWalkwayDef } from './CurvedWalkway'
import { TileStairs, type TileStairsDef } from './TileStairs'
import { PoolLadder, type PoolLadderDef } from './PoolLadder'
import { buildTiledBoxes } from './tiledGeometry'
import { setGroundSurface, removeGroundSurface } from './ground'
import { POOL_THEME } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'

// SALLE A1 du niveau -1 (aile des bassins) : toute la salle est un bassin.
// On entre par l'arche du hub sur un palier, une passerelle courbe traverse
// l'eau jusqu'au palier du coin opposé (future sortie vers A2), d'où un
// escalier descend dans l'eau. Deux échelles permettent de remonter sur la
// passerelle si on tombe. (Nage et apnée : étape 3.)

const A1 = getZoneBounds('minus1-a1')

// Coordonnées locales : u le long de X depuis minX, v le long de Z depuis minZ
function at(u: number, v: number) {
  return { x: A1.minX + u, z: A1.minZ + v }
}
function rect(u0: number, u1: number, v0: number, v1: number): ZoneBounds {
  return { minX: A1.minX + u0, maxX: A1.minX + u1, minZ: A1.minZ + v0, maxZ: A1.minZ + v1 }
}

// Le bassin occupe toute la salle. Côté hub et côté A2, le mur est percé
// (les arches) donc épais : sa face est avancée d'une demi-épaisseur, la
// paroi du bassin aussi (sinon elle est en retrait de 15 cm sous le mur)
export const A1_BASIN: PoolBasinDef = {
  id: 'minus1-a1-basin',
  bounds: { ...A1, minX: A1.minX + WALL_THICKNESS / 2, maxX: A1.maxX - WALL_THICKNESS / 2 },
  enterable: true,
  // Eau déclarée (depuis l'Ombre aquatique) : on y patauge à hauteur de
  // poitrine (plus lent, chaque pas fait du bruit et des ronds), et le
  // bruit réveille l'Ombre
  registerWater: true,
}
// Trou dans le sol de la salle (constante de module, voir RoomShell)
export const A1_FLOOR_HOLES: ZoneBounds[] = [A1_BASIN.bounds]

// Paliers au niveau du sol, pleins jusqu'au fond : devant l'arche d'entrée
// (centrée en Z sur MINUS1_SIDE_ARCH), et dans le coin opposé
const ARCH_V = (MINUS1_SIDE_ARCH.from + MINUS1_SIDE_ARCH.to) / 2 - A1.minZ
const LANDINGS: { id: string; bounds: ZoneBounds }[] = [
  { id: 'minus1-a1-landing-entry', bounds: rect(0, 2.4, ARCH_V - 1.85, 16) },
  { id: 'minus1-a1-landing-far', bounds: rect(11.6, 14, 0, 4.6) },
]

export const A1_WALKWAY: CurvedWalkwayDef = {
  id: 'minus1-a1-walkway',
  // Les deux bouts entrent bien dans leur palier en ligne droite,
  // perpendiculaires à son bord : la passerelle s'y raccorde sans laisser de
  // coin d'eau entre son flanc et le palier
  controlPoints: [
    at(1.2, ARCH_V),
    at(2.7, ARCH_V),
    at(3.7, ARCH_V - 0.25),
    at(5.0, 12.3),
    at(6.2, 10.0),
    at(8.0, 6.6),
    at(9.6, 3.9),
    at(10.9, 2.65),
    at(11.7, 2.6),
    at(12.8, 2.6),
  ],
  width: 1.6,
  topY: FLOOR_Y,
  bottomY: BASIN_BOTTOM_Y,
}

// Escalier qui descend du palier du fond dans l'eau, le long du mur maxX
const STAIRS: TileStairsDef = {
  id: 'minus1-a1-stairs',
  bounds: rect(12.4, 14, 4.6, 6.85),
  axis: 'z',
  highEnd: 'min',
  topY: FLOOR_Y,
  bottomY: BASIN_BOTTOM_Y,
  steps: 5,
}

// Deux échelles accrochées aux flancs de la passerelle, de part et d'autre,
// au tiers et aux deux tiers du parcours
function buildLadders(): PoolLadderDef[] {
  const samples = sampleWalkway(A1_WALKWAY)
  const half = A1_WALKWAY.width / 2
  return [
    { fraction: 0.35, side: 1, id: 'minus1-a1-ladder-1' },
    { fraction: 0.7, side: -1, id: 'minus1-a1-ladder-2' },
  ].map(({ fraction, side, id }) => {
    const s = samples[Math.round(fraction * (samples.length - 1))]
    const outward = { x: s.nx * side, z: s.nz * side }
    return {
      id,
      x: s.x + outward.x * half,
      z: s.z + outward.z * half,
      outward,
      topY: FLOOR_Y,
      bottomY: BASIN_BOTTOM_Y,
    }
  })
}
const LADDERS = buildLadders()

function Landings() {
  const geometry = useMemo(
    () => buildTiledBoxes(LANDINGS.map(({ bounds: b }) => ({ ...b, minY: BASIN_BOTTOM_Y, maxY: FLOOR_Y }))),
    [],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useSkinMaterial(POOL_THEME.floor, 1, 1, at(7, 8))

  useEffect(() => {
    LANDINGS.forEach(({ id, bounds }) => setGroundSurface(id, { bounds, y: FLOOR_Y }))
    return () => LANDINGS.forEach(({ id }) => removeGroundSurface(id))
  }, [])

  return <mesh geometry={geometry} material={material} receiveShadow />
}

export function PoolRoomA1() {
  return (
    <>
      <PoolBasin {...A1_BASIN} />
      <Landings />
      <CurvedWalkway def={A1_WALKWAY} />
      <TileStairs def={STAIRS} />
      {LADDERS.map((ladder) => (
        <PoolLadder key={ladder.id} def={ladder} />
      ))}
    </>
  )
}
