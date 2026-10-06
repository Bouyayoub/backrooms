import { useSyncExternalStore } from 'react'

// Un interrupteur par "feature" de la deuxième salle, pour pouvoir couper
// chacune séparément et voir laquelle fait freezer le jeu (voir aussi
// PerfMonitor.tsx pour les logs de performance).
export type DebugFlagKey =
  | 'secondRoomShell' // murs/sol/plafond de la boîte de la salle
  | 'ceilingPlane' // le plan texturé du plafond (ceiling_color.jpg)
  | 'ceilingLights' // les cadres lumineux + pointLights du plafond
  | 'sightBaffleWalls' // les deux murets
  | 'teddyBear' // le modèle 3D de l'ours en peluche

const flags: Record<DebugFlagKey, boolean> = {
  secondRoomShell: true,
  ceilingPlane: true,
  ceilingLights: true,
  sightBaffleWalls: true,
  teddyBear: true,
}

const listeners = new Set<() => void>()
function notify() {
  listeners.forEach((listener) => listener())
}

export function setDebugFlag(key: DebugFlagKey, value: boolean) {
  flags[key] = value
  console.log(`[debug] ${key} = ${value}`)
  notify()
}

export function toggleDebugFlag(key: DebugFlagKey) {
  setDebugFlag(key, !flags[key])
}

export function useDebugFlag(key: DebugFlagKey): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => flags[key],
  )
}

// TEMPORAIRE, dev uniquement : coupe/active une feature depuis la console
// (F12) pour isoler la cause d'un freeze, sans avoir à modifier le code.
//
//   debugFlags.set('ceilingLights', false)  → désactive les lumières du plafond
//   debugFlags.toggle('sightBaffleWalls')   → bascule les murets
//   debugFlags.list()                       → affiche l'état de toutes les features
if (import.meta.env.DEV) {
  const helper = {
    set: setDebugFlag,
    toggle: toggleDebugFlag,
    list: () => console.table(flags),
  }
  ;(window as unknown as { debugFlags: typeof helper }).debugFlags = helper
}
