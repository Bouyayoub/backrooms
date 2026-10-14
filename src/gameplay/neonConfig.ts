import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds, NEON_CORRIDOR_Z, NEON_CORRIDOR_WIDTH } from '../scene/zoneConfig'
import { NEON_COUNT, type NeonButtonId } from './neonState'

export { NEON_CORRIDOR_Z, NEON_CORRIDOR_WIDTH, NEON_COUNT }

const FLOOR_Y = -ROOM_HEIGHT / 2
export const NEON_CORRIDOR = getZoneBounds('neon-corridor')

// NEON_COUNT néons (8), un par tronçon de 3 m. Index 0 = côté salle B
// (entrée, est), index 7 = côté salle C (sortie, ouest).
export const NEON_SEGMENT_LENGTH = (NEON_CORRIDOR.maxX - NEON_CORRIDOR.minX) / NEON_COUNT

export function neonCenterX(index: number) {
  return NEON_CORRIDOR.maxX - NEON_SEGMENT_LENGTH * (index + 0.5)
}

// Tronçon sous lequel se trouve x (null hors du couloir)
export function neonIndexAt(x: number): number | null {
  if (x > NEON_CORRIDOR.maxX || x < NEON_CORRIDOR.minX) return null
  const index = Math.floor((NEON_CORRIDOR.maxX - x) / NEON_SEGMENT_LENGTH)
  return Math.min(NEON_COUNT - 1, Math.max(0, index))
}

// Boutons muraux, à côté de chaque bouche du couloir, côté sud. Murs
// épais : la face est à une demi-épaisseur de la frontière.
// - near : sur le mur ouest de la salle B, regardant vers B (+X)
// - far  : sur le mur est de la salle C, regardant vers C (-X)
const BUTTON_OFFSET_Z = NEON_CORRIDOR_WIDTH / 2 + 0.8
export const NEON_BUTTONS: { id: NeonButtonId; wallX: number; z: number; facing: 1 | -1 }[] = [
  { id: 'near', wallX: NEON_CORRIDOR.maxX + WALL_THICKNESS / 2, z: NEON_CORRIDOR_Z - BUTTON_OFFSET_Z, facing: 1 },
  { id: 'far', wallX: NEON_CORRIDOR.minX - WALL_THICKNESS / 2, z: NEON_CORRIDOR_Z - BUTTON_OFFSET_Z, facing: -1 },
]
export const NEON_BUTTON_Y = FLOOR_Y + 1.2
export const NEON_BUTTON_INTERACT_DISTANCE = 1.5

// Dans un tronçon éteint plus longtemps que ça : attrapé.
export const DARKNESS_GRACE = 0.3
