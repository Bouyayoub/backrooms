import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { ELEVATOR_DOOR_WIDTH, ELEVATOR_DOOR_Z, ELEVATOR_X, MINUS1_OFFSET } from '../scene/zoneConfig'
import type { Floor } from './elevatorState'

export { ELEVATOR_DOOR_WIDTH, ELEVATOR_DOOR_Z, ELEVATOR_X }

export const FLOOR_Y = -ROOM_HEIGHT / 2
export const ELEVATOR_DOOR_HEIGHT = 2.2

// Face du mur du hub, côté hub : le mur est épais (percé de la porte), sa
// face est avancée d'une demi-épaisseur vers le hub (+Z)
export const HUB_WALL_FACE_Z = ELEVATOR_DOOR_Z + WALL_THICKNESS / 2

// Afficheur du niveau, au-dessus du cadre de la porte
export const FLOOR_INDICATOR_Y = FLOOR_Y + ELEVATOR_DOOR_HEIGHT + 0.35

// Clavier mural, à droite de la porte vu depuis le hub (regard vers -Z :
// la droite est +X), à hauteur de main
export const KEYPAD_POSITION = {
  x: ELEVATOR_X + ELEVATOR_DOOR_WIDTH / 2 + 0.45,
  y: FLOOR_Y + 1.3,
  z: HUB_WALL_FACE_Z,
}
export const KEYPAD_INTERACT_DISTANCE = 1.6

// Décalage du décor de chaque niveau : le niveau -1 est le niveau 0
// déplacé de MINUS1_OFFSET (voir zoneConfig)
export function floorOffset(floor: Floor) {
  return floor === -1 ? MINUS1_OFFSET : { x: 0, z: 0 }
}
