import { ROOM_WIDTH } from '../scene/dimensions'

// Contre le mur droit (+X), avant le tableau (qui est à z = 3.5, côté mur
// gauche) : le joueur la croise en premier en sortant du point d'apparition
// (z = 6).
export const PHONE_X = ROOM_WIDTH / 2 - 0.5
export const PHONE_Z = 4.8

// Le modèle est réorienté pour faire face à l'intérieur du couloir (-X
// depuis le mur droit) ; si le sens est inversé une fois affiché, il suffit
// d'ajuster cette valeur (ajouter ou retrancher Math.PI).
export const PHONE_ROTATION_Y = 0

export const PHONE_TARGET_SIZE = 2.1 // plus grande dimension du modèle, en unités

// Généreuse volontairement : pas besoin d'entrer dans la cabine pour interagir
export const PHONE_INTERACT_DISTANCE = 1.7
