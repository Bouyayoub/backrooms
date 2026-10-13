import { ROOM_WIDTH } from '../scene/dimensions'
import { DOOR_Z, getZoneBounds } from '../scene/zoneConfig'

export { DOOR_Z }

export const WALL_THICKNESS = 0.3
export const DOOR_WIDTH = 1.2
export const DOOR_HEIGHT = 2.2
export const DOOR_THICKNESS = 0.15

// Sas à double plaque : une plaque de chaque côté de la porte, pour que le
// premier joueur passé puisse tenir la porte ouverte à celui resté derrière.
//
// - "near" : cachée dans l'angle fond-gauche de la deuxième salle, juste
//   derrière le muret gauche vu depuis le mur secret — il faut la trouver
//   avant de pouvoir repérer la porte.
// - "far" : dans la troisième salle, dans l'angle opposé (côté droit),
//   pour que le joueur qui vient de passer doive la chercher un instant.
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')
const PLATE_CORNER_X = ROOM_WIDTH / 2 - 1

export type DoorPlateId = 'near' | 'far'

export const DOOR_PLATES: { id: DoorPlateId; x: number; z: number }[] = [
  { id: 'near', x: -PLATE_CORNER_X, z: SECOND_ROOM_BOUNDS.minZ + 1 },
  { id: 'far', x: PLATE_CORNER_X, z: DOOR_Z - 1 },
]

export const PLATE_SIZE = 0.8
export const PLATE_HEIGHT = 0.06
// Plaque enfoncée : elle descend presque au ras du sol, retour visuel pour
// que l'autre joueur voie de loin si elle est tenue.
export const PLATE_PRESSED_HEIGHT = 0.015
export const PLATE_TRIGGER_RADIUS = 0.6
