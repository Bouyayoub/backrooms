import { registerRoomDebug } from '../debug/debugKeys'
import { getZoneBounds } from '../scene/zoneConfig'
import { WATER_Y } from '../scene/poolConfig'
import { A1_BASIN } from '../scene/PoolRoomA1'
import { createWaterShadow, type WaterShadow } from './shadowState'
import { A2_BOTTOM_Y, A2_SUCTION_MOUTH, A2_TANK } from './a2Config'
import { getA2Level } from './a2State'
import { F_BASIN, F_BONDE, F_BOTTOM_Y, F_SHADOW_DEPTH } from './fConfig'
import { getFLevel } from './fState'

// LES OMBRES AQUATIQUES du niveau -1 (voir shadowState) : une dans le
// bassin de A1, une dans la cuve de A2, une dans le grand bassin de la
// salle finale F. Toutes mortelles.

const A1 = getZoneBounds('minus1-a1')

// A1 : mortelle d'emblée, pour surprendre. On patauge vite (2,2 m/s) et une
// échelle ou un escalier n'est jamais à plus de ~5 m : 6 s suffisent pour
// ressortir, pas pour traîner
export const a1Shadow = createWaterShadow({
  id: 'a1',
  bounds: A1_BASIN.bounds,
  surfaceY: () => WATER_Y,
  // Repaire : le coin du bassin le plus loin de l'arche d'entrée
  lair: { x: A1.minX + 13, z: A1.minZ + 14.5 },
  tuning: { KILL_TIME: 6 },
})

// A2 : la cuve, seulement quand elle est assez pleine pour nager (vidée,
// l'Ombre est repartie dans la bouche de filtration : on peut descendre
// tourner la vanne du fond). Traverser la cuve (4,4 m) prend ~4,5 s en
// sautant du balcon (l'élan porte), ~7 s sans élan : 8 s laissent le temps
// de la traverser d'une traite, pas d'attendre dans l'eau que le niveau
// monte
const A2_ACTIVE_DEPTH = 1.3
export const a2Shadow = createWaterShadow({
  id: 'a2',
  bounds: A2_TANK,
  surfaceY: getA2Level,
  isActive: () => getA2Level() - A2_BOTTOM_Y > A2_ACTIVE_DEPTH,
  lair: { x: A2_SUCTION_MOUTH.x, z: A2_SUCTION_MOUTH.z },
  // Cuve étroite (4,4 m) : elle rôde un peu plus près
  tuning: { KILL_TIME: 8, WAKE_GRACE: 3, SILENT_WAKE: 2, STALK_RADIUS: 3.5 },
})

// F : le grand bassin de la salle finale, repaire = la Bonde. On la
// traverse de l'îlot au tunnel (~4 m, une fois le bassin vidé au seuil) :
// 9 s laissent le temps de descendre l'échelle et de nager d'une traite
export const fShadow = createWaterShadow({
  id: 'f',
  bounds: F_BASIN,
  surfaceY: getFLevel,
  isActive: () => getFLevel() - F_BOTTOM_Y > F_SHADOW_DEPTH,
  lair: { x: F_BONDE.x, z: F_BONDE.z },
  tuning: { KILL_TIME: 9, WAKE_GRACE: 3, SILENT_WAKE: 2, STALK_RADIUS: 3.5 },
})

export const WATER_SHADOWS: WaterShadow[] = [a1Shadow, a2Shadow, fShadow]

// Debug (touches habituelles, actives dans la salle)
function toggleShadows() {
  const disabled = !a1Shadow.disabled
  WATER_SHADOWS.forEach((shadow) => (shadow.disabled = disabled))
  console.log(`[debug] Ombres aquatiques ${disabled ? 'désactivées' : 'réactivées'}`)
}
registerRoomDebug(['minus1-a1'], 'A', 'Salle A1 : l’Ombre surgit et attaque le joueur (il doit être dans l’eau)', () => a1Shadow.debugAttackLocal())
registerRoomDebug(['minus1-a1', 'minus1-a2'], 'B', 'Salles A1/A2 : Ombres aquatiques désactivées / réactivées', toggleShadows)
