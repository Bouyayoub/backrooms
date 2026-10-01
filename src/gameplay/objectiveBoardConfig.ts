import { EXISTING_ZONE_OFFSET_Z } from '../scene/dimensions'

// Dimensions et position du tableau d'objectifs, accroché au mur gauche de la
// salle de spawn (côté -X).
export const BOARD_WIDTH = 2.4
export const BOARD_HEIGHT = 1.5
export const BOARD_FRAME = 0.1 // largeur du cadre
export const BOARD_DEPTH = 0.1 // épaisseur totale (cadre)
export const BOARD_CORK_DEPTH = 0.03 // épaisseur du fond de liège, en retrait du cadre

export const BOARD_Z = 4 + EXISTING_ZONE_OFFSET_Z // position centrée sur le mur de la salle de spawn
export const BOARD_CENTER_HEIGHT = 1.5 // hauteur du centre au-dessus du sol

export const BOARD_INTERACT_DISTANCE = 2.6
