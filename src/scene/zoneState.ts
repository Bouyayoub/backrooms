import { useSyncExternalStore } from 'react'
import { ZONES, INITIAL_UNLOCKED_ZONES, type ZoneId, getZoneBounds } from './zoneConfig'
import { START_POINT } from '../debug/debugStart'

// + les zones d'un départ de debug (voir debugStart), vide en temps normal
const unlockedZoneIds = new Set<ZoneId>([...INITIAL_UNLOCKED_ZONES, ...START_POINT.zones])
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((listener) => listener())
}

// Sauvegarde (voir save/)
export function getUnlockedZones() {
  return [...unlockedZoneIds]
}
export function restoreUnlockedZones(ids: unknown[]) {
  ZONES.forEach((zone) => {
    if (ids.includes(zone.id)) unlockZone(zone.id)
  })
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

// Le centre du joueur est-il dans une des zones débloquées ? Les murs (voir
// RoomShell) gardent déjà le joueur à distance des parois ; ceci empêche en
// plus d'entrer dans une zone pas encore débloquée.
export function isInsideUnlockedZones(x: number, z: number) {
  for (const id of unlockedZoneIds) {
    const b = getZoneBounds(id)
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true
  }
  return false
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
