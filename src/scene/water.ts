import type { ZoneBounds } from './zoneConfig'

// VOLUMES D'EAU : rectangles vus de dessus avec la hauteur de leur surface.
// Même principe que les surfaces de sol (ground.ts) : chaque bassin déclare
// son eau au montage et la retire au démontage. PlayerController s'en sert
// pour savoir si le joueur nage (l'eau est plus profonde que sa hauteur de
// flottaison, voir SWIM_WATERLINE).
const volumes = new Map<string, { bounds: ZoneBounds; surfaceY: number }>()

export function setWaterVolume(id: string, bounds: ZoneBounds, surfaceY: number) {
  volumes.set(id, { bounds, surfaceY })
}

export function removeWaterVolume(id: string) {
  volumes.delete(id)
}

// Hauteur de la surface de l'eau au point (x, z), ou null hors de l'eau
export function waterSurfaceAt(x: number, z: number): number | null {
  let surface: number | null = null
  for (const { bounds: b, surfaceY } of volumes.values()) {
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue
    if (surface === null || surfaceY > surface) surface = surfaceY
  }
  return surface
}

// COURANTS : un bassin peut entraîner les nageurs (bouche de filtration qui
// aspire). La fonction écrit dans `out` la vitesse du courant (m/s) au point
// (x, z) et renvoie true s'il y en a un. Ajouté au déplacement du joueur
// tant qu'il nage (voir PlayerController).
export type WaterCurrent = (x: number, z: number, out: { x: number; z: number }) => boolean
const currents = new Map<string, WaterCurrent>()

export function setWaterCurrent(id: string, current: WaterCurrent) {
  currents.set(id, current)
}

export function removeWaterCurrent(id: string) {
  currents.delete(id)
}

const part = { x: 0, z: 0 }
export function waterCurrentAt(x: number, z: number, out: { x: number; z: number }) {
  out.x = 0
  out.z = 0
  for (const current of currents.values()) {
    if (!current(x, z, part)) continue
    out.x += part.x
    out.z += part.z
  }
  return out.x !== 0 || out.z !== 0
}
