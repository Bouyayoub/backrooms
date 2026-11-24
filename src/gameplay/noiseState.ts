import { broadcastEvent } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'

// BRUIT : chaque pas, chaque atterrissage du joueur local « émet » un bruit
// (position + type). Les créatures qui chassent au bruit (Entité 66 dans la
// salle B1, et plus tard l'Ombre, le monstre de l'énigme 9...) s'abonnent
// ici. Chaque bruit est aussi envoyé à l'autre joueur : chez lui, le bruit
// est rejoué (`remote: true`), avec ses éclaboussures et son son, et ses
// créatures l'entendent de la même façon.

export type NoiseKind =
  // Pas sur un sol sec
  | 'step'
  // Pas dans l'eau peu profonde, debout puis accroupi (lent et discret)
  | 'wade'
  | 'wade-quiet'
  // Atterrissage d'un saut, au sec puis dans l'eau
  | 'land'
  | 'splash-land'
  // Brasse à la nage
  | 'swim'
  // Coup de bélier d'une vanne (salle B2) : très fort
  | 'clang'
  // Miroir qui pivote en grinçant (salle B3)
  | 'grind'
  // Moteur de la pompe principale qui tourne (salle F), répété
  | 'pump'
  // Photo : le déclencheur et le flash de l'appareil
  | 'flash'

// Force de chaque bruit : 1 = un pas dans l'eau
export const NOISE_FORCE: Record<NoiseKind, number> = {
  step: 0.2,
  wade: 1,
  'wade-quiet': 0.06,
  land: 0.5,
  'splash-land': 1.8,
  swim: 1.2,
  clang: 2,
  grind: 1,
  pump: 1.2,
  flash: 1.5,
}

export type NoiseEvent = { x: number; z: number; kind: NoiseKind; force: number; remote: boolean }
type NoiseListener = (noise: NoiseEvent) => void

const listeners = new Set<NoiseListener>()

export function onNoise(listener: NoiseListener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function dispatch(noise: NoiseEvent) {
  listeners.forEach((listener) => listener(noise))
}

// Le joueur local fait du bruit en (x, z)
export function emitNoise(x: number, z: number, kind: NoiseKind) {
  dispatch({ x, z, kind, force: NOISE_FORCE[kind], remote: false })
  broadcastEvent('noise', { x, z, kind })
}

onSharedEvent('noise', (payload) => {
  const x = Number(payload.x)
  const z = Number(payload.z)
  const kind = payload.kind as NoiseKind
  if (!Number.isFinite(x) || !Number.isFinite(z) || !(kind in NOISE_FORCE)) return
  dispatch({ x, z, kind, force: NOISE_FORCE[kind], remote: true })
})

// Debug et tests : un bruit fictif (non envoyé à l'autre joueur)
export function simulateNoise(x: number, z: number, kind: NoiseKind) {
  dispatch({ x, z, kind, force: NOISE_FORCE[kind], remote: false })
}
