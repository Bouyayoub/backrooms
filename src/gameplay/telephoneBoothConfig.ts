import { ROOM_WIDTH, EXISTING_ZONE_OFFSET_Z } from '../scene/dimensions'

// Contre le mur droit (+X) de la salle de spawn, en face du tableau d'objectifs.
export const PHONE_X = ROOM_WIDTH / 2 - 0.5
export const PHONE_Z = 4 + EXISTING_ZONE_OFFSET_Z

// Le modèle est réorienté pour faire face à l'intérieur du couloir (-X
// depuis le mur droit) ; si le sens est inversé une fois affiché, il suffit
// d'ajuster cette valeur (ajouter ou retrancher Math.PI).
export const PHONE_ROTATION_Y = 0

export const PHONE_TARGET_SIZE = 2.1 // plus grande dimension du modèle, en unités

// Généreuse volontairement : pas besoin d'entrer dans la cabine pour interagir
export const PHONE_INTERACT_DISTANCE = 1.7
