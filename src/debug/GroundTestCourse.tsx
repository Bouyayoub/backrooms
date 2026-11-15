import { useEffect } from 'react'
import * as THREE from 'three'
import { FLOOR_Y } from '../scene/dimensions'
import { setGroundSurface, removeGroundSurface, type GroundSurface } from '../scene/ground'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'
import { BASIN_BOTTOM_Y } from '../scene/poolConfig'
import { PoolBasin } from '../scene/PoolBasin'

// TEMPORAIRE, dev uniquement : parcours de test du sol à hauteur variable
// (étape 2 du niveau -1), dans la salle B1 encore vide. Départ direct :
// ?start=ground. Blocs en couleur unie : ce sont des maquettes, les vrais
// escaliers et échelles carrelés viendront à l'étape 1b.
//
// À tester, d'un bout à l'autre de la salle (en partant de l'arche) :
// - marche de 30 cm : on la monte en marchant ;
// - bloc de 90 cm : il faut sauter dessus ;
// - bloc de 1,5 m : trop haut, même en sautant ;
// - escalier vers une plateforme à 1,2 m : on monte, on redescend ou on
//   saute de la plateforme ;
// - fosse de 1,5 m : on y tombe, on ne remonte que par son escalier.

const B1 = getZoneBounds('minus1-b1')

// Rectangle en coordonnées locales de la salle (u le long de X depuis minX,
// v le long de Z depuis minZ)
function local(u0: number, u1: number, v0: number, v1: number): ZoneBounds {
  return { minX: B1.minX + u0, maxX: B1.minX + u1, minZ: B1.minZ + v0, maxZ: B1.minZ + v1 }
}

type Block = { id: string; bounds: ZoneBounds; height: number }
const BLOCKS: Block[] = [
  { id: 'step-30', bounds: local(9, 10.5, 9, 10.5), height: 0.3 },
  { id: 'block-90', bounds: local(9, 10.5, 5, 6.5), height: 0.9 },
  { id: 'block-150', bounds: local(9, 10.5, 1.5, 3), height: 1.5 },
  { id: 'platform-120', bounds: local(1, 4, 6, 9.5), height: 1.2 },
]

// Escaliers : rampe pour les déplacements, marches pour le dessin.
// `y` au bord min de l'axe, `toY` au bord max (voir GroundSurface.ramp).
type Stairs = { id: string; bounds: ZoneBounds; axis: 'x' | 'z'; y: number; toY: number; steps: number }
const STAIRS: Stairs[] = [
  // Monte vers -X jusqu'à la plateforme
  { id: 'stairs-up', bounds: local(4, 6.4, 7, 8.5), axis: 'x', y: FLOOR_Y + 1.2, toY: FLOOR_Y, steps: 6 },
  // Dans la fosse, contre son bord -Z : monte vers -Z jusqu'au sol
  { id: 'stairs-pit', bounds: local(1, 2.2, 11, 13.4), axis: 'z', y: FLOOR_Y, toY: BASIN_BOTTOM_Y, steps: 6 },
]

const PIT = { id: 'ground-test-pit', bounds: local(1, 5, 11, 15), water: false, enterable: true }
// Trou dans le sol de B1 (constante de module, voir RoomShell floorHoles)
export const GROUND_TEST_FLOOR_HOLES: ZoneBounds[] = import.meta.env.DEV ? [PIT.bounds] : []

const blockMaterial = new THREE.MeshLambertMaterial({ color: '#8fc3cf' })
const stairsMaterial = new THREE.MeshLambertMaterial({ color: '#c9a76a' })

function Box({ bounds, bottom, top, material }: { bounds: ZoneBounds; bottom: number; top: number; material: THREE.Material }) {
  const sx = bounds.maxX - bounds.minX
  const sz = bounds.maxZ - bounds.minZ
  return (
    <mesh position={[(bounds.minX + bounds.maxX) / 2, (bottom + top) / 2, (bounds.minZ + bounds.maxZ) / 2]} material={material} receiveShadow>
      <boxGeometry args={[sx, top - bottom, sz]} />
    </mesh>
  )
}

// Marches d'un escalier : chaque marche monte jusqu'à la hauteur de la rampe
// en son bord haut
function StairSteps({ stairs }: { stairs: Stairs }) {
  const { bounds, axis, y, toY, steps } = stairs
  const bottom = Math.min(y, toY)
  const span = axis === 'x' ? bounds.maxX - bounds.minX : bounds.maxZ - bounds.minZ
  const start = axis === 'x' ? bounds.minX : bounds.minZ
  return (
    <>
      {Array.from({ length: steps }, (_, i) => {
        const a = start + (span * i) / steps
        const b = start + (span * (i + 1)) / steps
        // Hauteur de la rampe au bord le plus haut de la marche
        const top = Math.max(y + ((toY - y) * i) / steps, y + ((toY - y) * (i + 1)) / steps)
        const stepBounds =
          axis === 'x' ? { ...bounds, minX: a, maxX: b } : { ...bounds, minZ: a, maxZ: b }
        return <Box key={i} bounds={stepBounds} bottom={bottom} top={top} material={stairsMaterial} />
      })}
    </>
  )
}

export function GroundTestCourse() {
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const entries: [string, GroundSurface][] = [
      ...BLOCKS.map((b): [string, GroundSurface] => [`ground-test-${b.id}`, { bounds: b.bounds, y: FLOOR_Y + b.height }]),
      ...STAIRS.map((s): [string, GroundSurface] => [
        `ground-test-${s.id}`,
        { bounds: s.bounds, y: s.y, ramp: { axis: s.axis, toY: s.toY } },
      ]),
    ]
    entries.forEach(([id, surface]) => setGroundSurface(id, surface))
    return () => entries.forEach(([id]) => removeGroundSurface(id))
  }, [])

  if (!import.meta.env.DEV) return null
  return (
    <>
      {BLOCKS.map((b) => (
        <Box key={b.id} bounds={b.bounds} bottom={FLOOR_Y} top={FLOOR_Y + b.height} material={blockMaterial} />
      ))}
      {STAIRS.map((s) => (
        <StairSteps key={s.id} stairs={s} />
      ))}
      <PoolBasin {...PIT} />
    </>
  )
}
