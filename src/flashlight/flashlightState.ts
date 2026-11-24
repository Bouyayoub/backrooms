import { useSyncExternalStore } from 'react'
import { broadcastEvent, isCapturingWorld, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { BATTERY_DURATION, BATTERY_LOW } from './flashlightConfig'
import { START_POINT } from '../debug/debugStart'

// LAMPE TORCHE du joueur local (niveau -2).
//
// - On la prend dans l'armoire technique du hub (2 lampes, une par joueur).
// - Elle s'allume toute seule dès qu'on entre dans le noir (le couloir, plus
//   le labyrinthe de tuyaux) et s'éteint en revenant au hub, éclairé.
// - Allumée, sa batterie se vide (BATTERY_DURATION secondes) ; on la
//   recharge au carton de piles du hub, ou avec des piles trouvées dans le
//   labyrinthe (voir gameplay/mazeBatteries).
//
// Chacun a sa lampe et sa batterie : rien de tout ça n'est partagé, sauf ce
// que l'autre joueur doit voir (lampes prises dans l'armoire ; son
// faisceau passe par l'état réseau, voir useNetworkSync).

// Départ de debug dans le labyrinthe : la lampe est déjà en main
let owned = START_POINT.zones.includes('minus2-maze')
// Charge de 0 (vide) à 1 (pleine)
let battery = 1
// Allumée à cette image (calculé par stepFlashlight)
let on = false
// Lampes de l'armoire déjà prises (par soi ou par l'autre joueur)
const takenLamps = new Set<number>()
// La sienne dans l'armoire (null : pas encore prise)
let ownLamp: number | null = null

const listeners = new Set<() => void>()
function notify() {
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function hasFlashlight() {
  return owned
}
export function getBattery() {
  return battery
}
export function isFlashlightOn() {
  return on
}
export function isBatteryLow() {
  return battery < BATTERY_LOW
}

// --- Armoire du hub -------------------------------------------------------
export function isLampTaken(index: number) {
  return takenLamps.has(index)
}

// Prend la lampe n° index de l'armoire (une seule par joueur)
export function takeFlashlight(index: number) {
  if (owned || takenLamps.has(index)) return false
  owned = true
  battery = 1
  ownLamp = index
  takenLamps.add(index)
  broadcastEvent('flashlight-taken', { index })
  notify()
  return true
}
onSharedEvent('flashlight-taken', (payload) => {
  takenLamps.add(Number(payload.index))
  notify()
})

// Un joueur rejoint : il arrive sans lampe et trouve dans l'armoire celle que
// l'hôte n'a pas prise (celle d'un ancien coéquipier y est revenue)
onPeerJoined(() => {
  if (isCapturingWorld()) return
  takenLamps.clear()
  if (ownLamp !== null) {
    takenLamps.add(ownLamp)
    broadcastEvent('flashlight-taken', { index: ownLamp })
  }
  notify()
})

// --- Sauvegarde (voir save/) --------------------------------------------------
export type SavedFlashlight = { lamp: number | null; battery: number }
export function getFlashlightSave(): SavedFlashlight {
  return { lamp: ownLamp, battery }
}
export function restoreFlashlight(saved: SavedFlashlight) {
  if (saved.lamp !== 0 && saved.lamp !== 1) return
  owned = true
  ownLamp = saved.lamp
  takenLamps.add(saved.lamp)
  battery = Math.min(1, Math.max(0, Number(saved.battery) || 0))
  notify()
}

// --- Recharge ---------------------------------------------------------------
// Carton de piles du hub : batterie pleine
export function refillBattery() {
  battery = 1
  notify()
}

// Piles trouvées dans le labyrinthe (voir gameplay/mazeBatteries) : ajoute
// `charge` à la batterie
export function addBatteryCharge(charge: number) {
  if (!owned) return false
  battery = Math.min(1, battery + charge)
  notify()
  return true
}

// --- Chaque image -----------------------------------------------------------
// `inDarkZone` : le joueur est dans une zone sans lumière (couloir,
// labyrinthe). Renvoie true si la lampe vient de s'allumer ou de s'éteindre.
export function stepFlashlight(delta: number, inDarkZone: boolean) {
  const next = owned && inDarkZone && battery > 0
  if (next) battery = Math.max(0, battery - delta / BATTERY_DURATION)
  const changed = next !== on
  on = next
  if (changed) notify()
  return changed
}

// Force du faisceau (0 à 1) selon la charge : pleine puissance au-dessus de
// BATTERY_LOW, puis elle faiblit et vacille de plus en plus
export function beamPower(time: number) {
  if (flashOverride !== null) return flashOverride
  if (!on) return 0
  if (battery >= BATTERY_LOW) return 1
  const low = battery / BATTERY_LOW // 1 → 0
  const dim = 0.35 + 0.65 * low
  // Vacillements : de plus en plus fréquents à mesure qu'elle se vide
  const flicker = Math.sin(time * 23) + Math.sin(time * 7.7) > 1.3 + low * 0.6 ? 0.25 : 1
  return dim * flicker
}

// Mise en scène (mort dans le noir) : la lampe morte se rallume par à-coups.
// null = fonctionnement normal
let flashOverride: number | null = null
export function setFlashlightOverride(power: number | null) {
  flashOverride = power
}

// --- Debug ------------------------------------------------------------------
export function debugGiveFlashlight() {
  if (!owned) {
    const free = [0, 1].find((index) => !takenLamps.has(index)) ?? 0
    takenLamps.add(free)
    ownLamp = free
    owned = true
  }
  battery = 1
  notify()
}
export function debugSetBattery(value: number) {
  battery = value
  notify()
}

// Pour l'interface (jauge, armoire) : se met à jour à chaque changement
// d'état (pas à chaque baisse de la batterie : la jauge lit getBattery()
// elle-même à chaque image)
let version = 0
listeners.add(() => version++)
export function useFlashlightVersion() {
  return useSyncExternalStore(subscribe, () => version)
}
