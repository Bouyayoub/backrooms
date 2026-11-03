import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds, VENT_DOOR_Z, VENT_DOOR_WIDTH, DUCT_Z, DUCT_WIDTH } from '../scene/zoneConfig'

export { VENT_DOOR_Z, VENT_DOOR_WIDTH, DUCT_Z, DUCT_WIDTH }

const FLOOR_Y = -ROOM_HEIGHT / 2
const ROOM = getZoneBounds('vent-room')
const EXIT_ROOM = getZoneBounds('vent-exit-room')

// Porte (côté salle A) et sortie du couloir (côté salle B), sur les deux
// murs du massif.
export const VENT_DOOR_X = ROOM.minX
export const VENT_DOOR_EXIT_X = EXIT_ROOM.maxX
export const VENT_DOOR_HEIGHT = 2.2

// Conduit : 1,5 m de haut. Assez pour le modèle accroupi (dont la tête
// dépassait d'un conduit de 1,2 m), trop bas pour la tête debout (~1,75 m) :
// on n'y passe qu'accroupi.
export const DUCT_HEIGHT = 1.5
export const DUCT_CEILING_Y = FLOOR_Y + DUCT_HEIGHT
export const DUCT_ENTRY_X = ROOM.minX
export const DUCT_EXIT_X = EXIT_ROOM.maxX

// "Manivelle" : vanne à volant debout au sol, à 5 m de la grille, face à
// elle : celui qui la tient regarde son coéquipier entrer dans le conduit,
// mais ne peut pas le suivre. Taille au sol (pied) et hauteur (volant).
export const WINCH_X = ROOM.minX + 5
export const WINCH_Z = DUCT_Z
export const WINCH_POST_SIZE = 0.36
export const WINCH_POST_HEIGHT = 1.05
export const WINCH_INTERACT_DISTANCE = 1.4

// Levier sur le mur du massif côté salle B (mur épais : sa face est à une
// demi-épaisseur de la frontière), à 2 m de la sortie du couloir.
export const LEVER_WALL_X = EXIT_ROOM.maxX - WALL_THICKNESS / 2
export const LEVER_Z = VENT_DOOR_Z - 2
export const LEVER_Y = FLOOR_Y + 1.3
export const LEVER_INTERACT_DISTANCE = 1.5
