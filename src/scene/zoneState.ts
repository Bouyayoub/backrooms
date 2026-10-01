import { useSyncExternalStore } from 'react'
import {
  ZONES,
  INITIAL_UNLOCKED_ZONES,
  type ZoneId,
  type ZoneBounds,
  getZoneBounds,
} from './zoneConfig'

const unlockedZoneIds = new Set<ZoneId>(INITIAL_UNLOCKED_ZONES)
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

function unlockZone(id: ZoneId) {
  if (unlockedZoneIds.has(id)) return
  unlockedZoneIds.add(id)
  notify()
}

// À appeler chaque frame avec la position (proposée) du joueur : débloque
// toute zone dont la condition est atteinte. Irréversible — une zone
// débloquée le reste, on ne retire jamais une salle déjà visitée.
export function checkZoneUnlocks(pos: { x: number; z: number }) {
  ZONES.forEach((zone) => {
    if (!zone.unlocksWhen || unlockedZoneIds.has(zone.id)) return
    if (zone.unlocksWhen(pos)) unlockZone(zone.id)
  })
}

// Étendue Z réellement praticable : l'union des zones débloquées, pour que
// le clamp du joueur s'ouvre au fur et à mesure plutôt que de couvrir toute
// la carte dès le départ (ce qui laisserait marcher dans des zones pas
// encore montées).
export function getWalkableZBounds(): ZoneBounds {
  let minZ = Infinity
  let maxZ = -Infinity
  unlockedZoneIds.forEach((id) => {
    const bounds = getZoneBounds(id)
    minZ = Math.min(minZ, bounds.minZ)
    maxZ = Math.max(maxZ, bounds.maxZ)
  })
  return { minZ, maxZ }
}

// Bornes de la zone où se trouve actuellement la position donnée (sert à la
// caméra : contrairement au joueur, elle doit rester bloquée par la
// frontière de la zone courante même si celle-ci est un passage franchissable
// par le joueur — ex: le mur secret — pour ne jamais voir au travers tant
// qu'on ne l'a pas réellement traversé soi-même).
export function getCurrentZoneBounds(z: number): ZoneBounds {
  for (const zone of ZONES) {
    if (!unlockedZoneIds.has(zone.id)) continue
    if (z >= zone.bounds.minZ && z <= zone.bounds.maxZ) return zone.bounds
  }
  return getWalkableZBounds()
}

export function useIsZoneUnlocked(id: ZoneId) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => unlockedZoneIds.has(id),
  )
}
