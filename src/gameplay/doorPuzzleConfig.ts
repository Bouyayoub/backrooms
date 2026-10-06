import { ROOM_WIDTH } from '../scene/dimensions'
import { DOOR_Z, getZoneBounds } from '../scene/zoneConfig'

export { DOOR_Z }

export const WALL_THICKNESS = 0.3
export const DOOR_WIDTH = 1.2
export const DOOR_HEIGHT = 2.2
export const DOOR_THICKNESS = 0.15

// Plaque cachée dans l'angle fond-gauche de la deuxième salle, juste
// derrière le muret gauche vu depuis le mur secret — il faut la trouver
// avant de pouvoir repérer la porte.
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')
export const PLATE_X = -(ROOM_WIDTH / 2 - 1)
export const PLATE_Z = SECOND_ROOM_BOUNDS.minZ + 1
export const PLATE_SIZE = 0.8
export const PLATE_HEIGHT = 0.06
export const PLATE_TRIGGER_RADIUS = 0.6
