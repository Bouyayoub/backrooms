import { FLOOR_Y, ROOM_HEIGHT } from './dimensions'
import type { ZoneBounds } from './zoneConfig'

// SOL À HAUTEUR VARIABLE
//
// Par défaut, le sol est partout à FLOOR_Y (tout le niveau 0). Les surfaces
// enregistrées ici le modifient localement : plateforme, marche, rampe ou
// escalier, fond d'un bassin. Même principe que les colliders : chaque
// composant déclare ses surfaces au montage et les retire au démontage.
//
// - Une surface est un rectangle vu de dessus, avec une hauteur (le dessus)
//   et une épaisseur : pleine jusqu'en bas par défaut (bloc, estrade), ou
//   fine (passerelle sous laquelle on peut passer).
// - Une rampe a une hauteur qui varie le long d'un axe. Un escalier est une
//   rampe pour les déplacements (on monte en douceur), ses marches ne sont
//   qu'un dessin.
// - Un trou retire le sol par défaut dans son rectangle (bassin) : seules
//   les surfaces posées dedans (le fond) y portent le joueur.
//
// Le joueur (voir PlayerController) monte seul une petite marche
// (STEP_UP), tombe de tout ce qui est plus haut, et ne traverse pas une
// surface trop haute pour être enjambée : elle lui fait obstacle.

export type GroundSurface = {
  bounds: ZoneBounds
  // Hauteur du dessus (monde). Pour une rampe : hauteur au bord min de l'axe
  y: number
  // Rampe : hauteur au bord max de l'axe (X ou Z)
  ramp?: { axis: 'x' | 'z'; toY: number }
  // Épaisseur sous le dessus ; absente = pleine jusqu'en bas
  thickness?: number
  // Chemin courbe (passerelle) : la surface n'est que la bande de demi-
  // largeur halfWidth autour de cette ligne brisée ; `bounds` doit alors
  // l'englober (test rapide)
  path?: { points: { x: number; z: number }[]; halfWidth: number }
}

const surfaces = new Map<string, GroundSurface>()
const holes = new Map<string, ZoneBounds>()
// Plafond de chaque salle (RoomShell), pour la caméra
const ceilings = new Map<string, { bounds: ZoneBounds; y: number }>()

export function setGroundSurface(id: string, surface: GroundSurface) {
  surfaces.set(id, surface)
}
export function removeGroundSurface(id: string) {
  surfaces.delete(id)
}
export function setFloorHole(id: string, bounds: ZoneBounds) {
  holes.set(id, bounds)
}
export function removeFloorHole(id: string) {
  holes.delete(id)
}
export function setCeiling(id: string, bounds: ZoneBounds, y: number) {
  ceilings.set(id, { bounds, y })
}

// Plafonds bas sous le sol d'une salle (tunnel de la salle F, sous un
// quai) : ils ne comptent que pour qui est dessous (pieds plus bas que le
// plafond), pas pour qui marche sur le quai au-dessus
const lowCeilings = new Map<string, { bounds: ZoneBounds; y: number }>()
export function setLowCeiling(id: string, bounds: ZoneBounds, y: number) {
  lowCeilings.set(id, { bounds, y })
}
export function removeLowCeiling(id: string) {
  lowCeilings.delete(id)
}
export function removeCeiling(id: string) {
  ceilings.delete(id)
}

function contains(b: ZoneBounds, x: number, z: number) {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
}

// Distance (au carré) du point à la ligne brisée
function distanceToPathSq(points: { x: number; z: number }[], x: number, z: number) {
  let best = Infinity
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const abx = b.x - a.x
    const abz = b.z - a.z
    const lengthSq = abx * abx + abz * abz
    const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((x - a.x) * abx + (z - a.z) * abz) / lengthSq))
    const dx = x - (a.x + abx * t)
    const dz = z - (a.z + abz * t)
    best = Math.min(best, dx * dx + dz * dz)
  }
  return best
}

function surfaceContains(surface: GroundSurface, x: number, z: number) {
  if (!contains(surface.bounds, x, z)) return false
  if (!surface.path) return true
  const { points, halfWidth } = surface.path
  return distanceToPathSq(points, x, z) <= halfWidth * halfWidth
}

// Hauteur du dessus d'une surface au point (x, z) (supposé dedans)
export function surfaceTopAt(surface: GroundSurface, x: number, z: number) {
  if (!surface.ramp) return surface.y
  const { axis, toY } = surface.ramp
  const b = surface.bounds
  const t = axis === 'x' ? (x - b.minX) / (b.maxX - b.minX) : (z - b.minZ) / (b.maxZ - b.minZ)
  return surface.y + (toY - surface.y) * Math.min(1, Math.max(0, t))
}

function isInHole(x: number, z: number) {
  for (const hole of holes.values()) if (contains(hole, x, z)) return true
  return false
}

// Sol sous le point (x, z) qu'on peut atteindre depuis la hauteur maxY :
// le dessus le plus haut qui ne dépasse pas maxY. Sous une passerelle, on
// garde le sol d'en dessous. -Infinity s'il n'y a rien (trou sans fond).
export function groundHeightAt(x: number, z: number, maxY = Infinity) {
  let ground = isInHole(x, z) ? -Infinity : FLOOR_Y
  if (ground > maxY) ground = -Infinity
  for (const surface of surfaces.values()) {
    if (!surfaceContains(surface, x, z)) continue
    const top = surfaceTopAt(surface, x, z)
    if (top <= maxY && top > ground) ground = top
  }
  return ground
}

// Une surface occupe-t-elle la tranche de hauteur [fromY, toY] au point
// (x, z) ? (le corps du joueur au-dessus de ce qu'il peut enjamber)
export function isGroundBlocking(x: number, z: number, fromY: number, toY: number) {
  // Le sol par défaut est un bloc plein sous FLOOR_Y : vu du fond d'un
  // trou (bassin), son bord est une paroi
  if (FLOOR_Y > fromY && !isInHole(x, z)) return true
  for (const surface of surfaces.values()) {
    if (!surfaceContains(surface, x, z)) continue
    const top = surfaceTopAt(surface, x, z)
    const bottom = surface.thickness === undefined ? -Infinity : top - surface.thickness
    if (top > fromY && bottom < toY) return true
  }
  return false
}

// Plafond au-dessus du point (x, z) : celui de la salle (RoomShell), sinon
// celui des backrooms
// `feetY` (pieds du joueur) : prend aussi en compte les plafonds bas sous
// lesquels il se trouve
export function ceilingHeightAt(x: number, z: number, feetY?: number) {
  let y = FLOOR_Y + ROOM_HEIGHT
  for (const ceiling of ceilings.values()) {
    if (contains(ceiling.bounds, x, z)) {
      y = ceiling.y
      break
    }
  }
  if (feetY !== undefined) {
    for (const ceiling of lowCeilings.values()) {
      if (feetY < ceiling.y && contains(ceiling.bounds, x, z)) y = Math.min(y, ceiling.y)
    }
  }
  return y
}
