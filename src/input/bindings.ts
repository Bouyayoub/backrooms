import { useSyncExternalStore } from 'react'
import { getSettings, subscribeSettings, updateSettings } from '../settings/settings'

// TOUCHES DU JEU (PC) : une touche par action, modifiable dans le menu
// Commandes et gardée dans les réglages.
//
// Une touche est notée par event.code (sa position physique, la même sur
// tous les claviers), ou Mouse0 / Mouse1 / Mouse2 pour un bouton de souris.
// Pour l'afficher, on cherche ce qui est écrit dessus (« A » pour KeyQ sur un
// clavier AZERTY) : voir keyLabel.

export type ActionId =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'crouch'
  | 'interact'
  | 'camera'
  | 'closeCamera'
  | 'gallery'

export const ACTIONS: { id: ActionId; name: string; code: string }[] = [
  { id: 'forward', name: 'Avancer', code: 'KeyW' },
  { id: 'back', name: 'Reculer', code: 'KeyS' },
  { id: 'left', name: 'Aller à gauche', code: 'KeyA' },
  { id: 'right', name: 'Aller à droite', code: 'KeyD' },
  { id: 'jump', name: 'Sauter / grimper', code: 'Space' },
  { id: 'crouch', name: "S'accroupir", code: 'ShiftLeft' },
  { id: 'interact', name: 'Interagir (maintenir si besoin)', code: 'KeyE' },
  { id: 'camera', name: "Sortir l'appareil / prendre la photo", code: 'KeyQ' },
  { id: 'closeCamera', name: "Ranger l'appareil", code: 'Mouse2' },
  { id: 'gallery', name: 'Galerie de photos', code: 'KeyG' },
]

// Deuxième touche, toujours la même (flèches, Maj de droite)
const ALTERNATES: Partial<Record<ActionId, string>> = {
  forward: 'ArrowUp',
  back: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  crouch: 'ShiftRight',
}

// Touches qu'on ne peut pas donner à une action (Échap : menu)
export const RESERVED_CODES = ['Escape']

export function bindingOf(action: ActionId) {
  return getSettings().bindings[action] ?? ACTIONS.find(({ id }) => id === action)!.code
}

// Action d'une touche (null : aucune)
export function actionOf(code: string): ActionId | null {
  for (const { id } of ACTIONS) if (bindingOf(id) === code) return id
  for (const { id } of ACTIONS) if (ALTERNATES[id] === code) return id
  return null
}

// Donne une touche à une action ; si elle servait déjà à une autre, les deux
// actions échangent leurs touches (aucune ne se retrouve sans touche)
export function setBinding(action: ActionId, code: string) {
  if (RESERVED_CODES.includes(code)) return false
  const bindings = { ...getSettings().bindings }
  const previous = bindingOf(action)
  const other = ACTIONS.find(({ id }) => id !== action && bindingOf(id) === code)
  bindings[action] = code
  if (other) bindings[other.id] = previous
  updateSettings({ bindings })
  return true
}

export function resetBindings() {
  updateSettings({ bindings: {} })
}

// --- Nom affiché d'une touche -------------------------------------------------
const SPECIAL: Record<string, string> = {
  Space: 'Espace',
  ShiftLeft: 'Maj gauche',
  ShiftRight: 'Maj droite',
  ControlLeft: 'Ctrl gauche',
  ControlRight: 'Ctrl droite',
  AltLeft: 'Alt',
  AltRight: 'Alt Gr',
  Enter: 'Entrée',
  Tab: 'Tab',
  Backspace: 'Retour',
  CapsLock: 'Verr. Maj',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Mouse0: 'Clic gauche',
  Mouse1: 'Clic molette',
  Mouse2: 'Clic droit',
}

// Ce qui est écrit sur les touches : donné par le navigateur quand il le
// sait (Chrome, Edge), sinon appris au fur et à mesure des appuis
const printed = new Map<string, string>()
let version = 0
const listeners = new Set<() => void>()
function learned() {
  version++
  listeners.forEach((listener) => listener())
}

type KeyboardLayout = { getLayoutMap?: () => Promise<Map<string, string>> }
;(navigator as Navigator & { keyboard?: KeyboardLayout }).keyboard
  ?.getLayoutMap?.()
  .then((layout) => {
    layout.forEach((key, code) => printed.set(code, key.toUpperCase()))
    learned()
  })
  .catch(() => {
    // Indisponible (Firefox, Safari) : noms appris en jouant
  })

window.addEventListener('keydown', (e) => {
  if (e.key.length !== 1 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
  const label = e.key.toUpperCase()
  if (label.trim() === '' || printed.get(e.code) === label) return
  printed.set(e.code, label)
  learned()
})

export function keyLabel(code: string) {
  return SPECIAL[code] ?? printed.get(code) ?? code.replace(/^(Key|Digit|Numpad)/, '')
}

// Noms des touches dans l'interface : se met à jour si le joueur les change
export function useKeyLabel(action: ActionId) {
  useSyncExternalStore(subscribeSettings, getSettings)
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => version,
  )
  return keyLabel(bindingOf(action))
}
