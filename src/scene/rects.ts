import type { ZoneBounds } from './zoneConfig'

// Rectangles de `room` hors des `holes` (découpe en grille, puis cases
// voisines d'une même rangée fusionnées)
export function rectsOutside(room: ZoneBounds, holes: ZoneBounds[]): ZoneBounds[] {
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
  const xs = [...new Set([room.minX, room.maxX, ...holes.flatMap((h) => [clamp(h.minX, room.minX, room.maxX), clamp(h.maxX, room.minX, room.maxX)])])].sort((a, b) => a - b)
  const zs = [...new Set([room.minZ, room.maxZ, ...holes.flatMap((h) => [clamp(h.minZ, room.minZ, room.maxZ), clamp(h.maxZ, room.minZ, room.maxZ)])])].sort((a, b) => a - b)
  const inHole = (x: number, z: number) => holes.some((h) => x > h.minX && x < h.maxX && z > h.minZ && z < h.maxZ)
  const result: ZoneBounds[] = []
  for (let j = 0; j < zs.length - 1; j++) {
    let start: number | null = null
    for (let i = 0; i < xs.length - 1; i++) {
      const free = !inHole((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)
      if (free && start === null) start = xs[i]
      if (!free && start !== null) {
        result.push({ minX: start, maxX: xs[i], minZ: zs[j], maxZ: zs[j + 1] })
        start = null
      }
    }
    if (start !== null) result.push({ minX: start, maxX: xs[xs.length - 1], minZ: zs[j], maxZ: zs[j + 1] })
  }
  return result
}
