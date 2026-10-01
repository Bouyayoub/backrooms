import { EXISTING_ZONE_OFFSET_Z } from './dimensions'

// La salle à piliers occupe tout l'espace ajouté au-delà de l'ancienne salle 2
// (qui se terminait à z = -8, donc désormais à z = -8 + EXISTING_ZONE_OFFSET_Z),
// jusqu'au fond de la carte.
export const PILLAR_HALL_NEAR_Z = -8 + EXISTING_ZONE_OFFSET_Z

// Rectangulaires, pas carrés : plus large (face qu'on voit en marchant dans
// le couloir, pour mieux boucher la vue) que profond.
export const PILLAR_WIDTH_X = 1.4
export const PILLAR_WIDTH_Z = 0.6

// Première/dernière rangée en retrait du seuil et du mur du fond, pour
// laisser un peu d'air à l'entrée et à la sortie de la salle.
export const PILLAR_ROW_START_Z = PILLAR_HALL_NEAR_Z - 4
export const PILLAR_ROW_END_Z = PILLAR_ROW_START_Z - 22
export const PILLAR_ROW_SPACING = 4.5

// Distance au centre pour chaque pilier d'une rangée (donc une allée centrale
// de 2 × PILLAR_X_OFFSET − PILLAR_WIDTH_X de large), avec un décalage alterné
// d'une rangée à l'autre pour casser l'alignement parfait et mieux couper la
// vue en diagonale.
export const PILLAR_X_OFFSET = 2
export const PILLAR_ZIGZAG_SHIFT = 0.6
