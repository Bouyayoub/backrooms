import { FLOOR_Y, POOL_ROOM_HEIGHT } from '../scene/dimensions'

// CONDUIT DE VENTILATION de l'aile technique (salles B1, B2) : un conduit
// métallique de section rectangulaire fait le tour de la salle, collé au
// plafond et aux murs. Sa face tournée vers la salle porte des grilles,
// derrière lesquelles il fait noir. C'est le terrier de l'Entité 66.
//
// Une position dans le conduit = une abscisse `s` le long de sa ligne
// médiane, un rectangle parcouru dans l'ordre sud (minZ, vers +X) → est
// (vers +Z) → nord (vers -X) → ouest (vers -Z).

export const DUCT_DEPTH = 0.7 // profondeur depuis le mur
export const DUCT_BOTTOM_Y = FLOOR_Y + POOL_ROOM_HEIGHT - 0.68
export const DUCT_TOP_Y = FLOOR_Y + POOL_ROOM_HEIGHT - 0.02
export const DUCT_CENTER_Y = (DUCT_BOTTOM_Y + DUCT_TOP_Y) / 2

// Grilles : sur la face avant du conduit. `normal` : vers la salle.
// `along` : axe de la face ('x' ou 'z').
export const GRILLE_WIDTH = 0.7
export const GRILLE_HEIGHT = 0.46

export type WallFaces = { west: number; east: number; south: number; north: number }

export type GrilleSpot = { x: number; z: number; along: 'x' | 'z'; normal: { x: number; z: number } }
export type GrilleDef = GrilleSpot & { index: number; y: number; s: number }

// Grille posée sur un côté du conduit, à `at` (coordonnée le long du mur)
export function grilleOn(faces: WallFaces, side: 'south' | 'north' | 'west' | 'east', at: number): GrilleSpot {
  switch (side) {
    case 'south':
      return { x: at, z: faces.south + DUCT_DEPTH, along: 'x', normal: { x: 0, z: 1 } }
    case 'north':
      return { x: at, z: faces.north - DUCT_DEPTH, along: 'x', normal: { x: 0, z: -1 } }
    case 'west':
      return { x: faces.west + DUCT_DEPTH, z: at, along: 'z', normal: { x: 1, z: 0 } }
    case 'east':
      return { x: faces.east - DUCT_DEPTH, z: at, along: 'z', normal: { x: -1, z: 0 } }
  }
}

export type VentDuct = ReturnType<typeof createVentDuct>

export function createVentDuct(faces: WallFaces, spots: GrilleSpot[]) {
  const x0 = faces.west + DUCT_DEPTH / 2
  const x1 = faces.east - DUCT_DEPTH / 2
  const z0 = faces.south + DUCT_DEPTH / 2
  const z1 = faces.north - DUCT_DEPTH / 2
  const sideX = x1 - x0
  const sideZ = z1 - z0
  const loopLength = 2 * (sideX + sideZ)

  function pointAt(s: number, out: { x: number; z: number }) {
    let d = ((s % loopLength) + loopLength) % loopLength
    if (d < sideX) {
      out.x = x0 + d
      out.z = z0
      return out
    }
    d -= sideX
    if (d < sideZ) {
      out.x = x1
      out.z = z0 + d
      return out
    }
    d -= sideZ
    if (d < sideX) {
      out.x = x1 - d
      out.z = z1
      return out
    }
    d -= sideX
    out.x = x0
    out.z = z1 - d
    return out
  }

  // Abscisse du point du circuit le plus proche de (x, z)
  function nearestS(x: number, z: number) {
    const cx = Math.min(x1, Math.max(x0, x))
    const cz = Math.min(z1, Math.max(z0, z))
    const candidates = [
      { s: cx - x0, d: Math.hypot(x - cx, z - z0) },
      { s: sideX + (cz - z0), d: Math.hypot(x - x1, z - cz) },
      { s: sideX + sideZ + (x1 - cx), d: Math.hypot(x - cx, z - z1) },
      { s: 2 * sideX + sideZ + (z1 - cz), d: Math.hypot(x - x0, z - cz) },
    ]
    return candidates.reduce((best, c) => (c.d < best.d ? c : best)).s
  }

  // Écart signé le plus court de `from` à `to` sur la boucle
  function delta(from: number, to: number) {
    let d = (to - from) % loopLength
    if (d > loopLength / 2) d -= loopLength
    if (d < -loopLength / 2) d += loopLength
    return d
  }

  const grilles: GrilleDef[] = spots.map((spot, index) => ({ ...spot, index, y: DUCT_CENTER_Y, s: nearestS(spot.x, spot.z) }))

  return { faces, loopLength, pointAt, nearestS, delta, grilles }
}
