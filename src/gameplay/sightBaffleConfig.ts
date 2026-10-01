import { getZoneBounds } from '../scene/zoneConfig'

const { minZ, maxZ } = getZoneBounds('second-room')

export const BAFFLE_WALL_THICKNESS = 0.2

// Un seul plan en Z, au milieu de la salle (pas deux décalés comme avant :
// plus de zigzag, on traverse tout droit par le passage central).
export const BAFFLE_WALL_Z = (minZ + maxZ) / 2

// Passage central : les deux murets avancent chacun depuis leur mur latéral
// jusqu'à cette largeur de passage, leurs bordures intérieures se faisant
// face de part et d'autre du vide central.
export const BAFFLE_GAP_WIDTH = 1.6
