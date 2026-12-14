import { useSyncExternalStore } from 'react'

// RÉGLAGES DU JOUEUR (volume, sensibilité de la souris, touches), gardés sur
// l'appareil dans localStorage : ils ne dépendent pas de la partie en cours.
// Les touches elles-mêmes : voir input/bindings.

export type Settings = {
  // Volume général, de 0 à 1
  volume: number
  // Multiplicateur de la vitesse du regard (1 = normal)
  sensitivity: number
  // Touches changées par le joueur : action → touche (event.code, ou
  // Mouse0/1/2 pour un bouton de souris). Absente = touche par défaut
  bindings: Record<string, string>
  // ATH tactile (joystick, boutons d'action, bouton pause) : sur PC, le
  // joueur peut le masquer ; sur téléphone il est toujours affiché
  touchHud: boolean
}

const STORAGE_KEY = 'backrooms-settings'
const DEFAULTS: Settings = { volume: 1, sensitivity: 1, bindings: {}, touchHud: true }

function clamp(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

function load(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Settings>
    const bindings: Record<string, string> = {}
    for (const [action, code] of Object.entries(stored.bindings ?? {})) if (typeof code === 'string') bindings[action] = code
    return {
      volume: clamp(stored.volume, 0, 1, DEFAULTS.volume),
      sensitivity: clamp(stored.sensitivity, 0.2, 3, DEFAULTS.sensitivity),
      bindings,
      touchHud: typeof stored.touchHud === 'boolean' ? stored.touchHud : DEFAULTS.touchHud,
    }
  } catch {
    // Stockage indisponible (navigation privée) ou abîmé : valeurs par défaut
    return DEFAULTS
  }
}

let settings = load()
const listeners = new Set<() => void>()

export function subscribeSettings(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSettings() {
  return settings
}

export function updateSettings(changes: Partial<Settings>) {
  settings = { ...settings, ...changes }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Non gardé d'une fois sur l'autre, mais appliqué
  }
  listeners.forEach((listener) => listener())
}

export function useSettings() {
  return useSyncExternalStore(subscribeSettings, getSettings)
}
