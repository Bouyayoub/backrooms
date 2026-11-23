import { getZoneBounds, MINUS2_CORRIDOR_WIDTH, MINUS2_CORRIDOR_X, MINUS2_OFFSET } from '../scene/zoneConfig'
import { FLOOR_Y, WALL_THICKNESS } from '../scene/dimensions'

// PLAN DU HUB DU NIVEAU -2 (petite salle de béton, 7 × 8 m, 3 m sous
// plafond). En arrivant par l'escalier (mur Sud), regard vers +Z :
//   - à gauche (mur Ouest, -X) : l'armoire technique (2 lampes torches) et
//     l'établi avec le carton de piles ;
//   - à droite (mur Est, +X) : le tableau en liège ;
//   - en face (mur Nord, +Z) : l'entrée du couloir noir (futur labyrinthe) ;
//   - quatre lampes murales grillagées en carré, lumière jaunâtre.

export const MINUS2_HUB = getZoneBounds('minus2-hub')
export const MINUS2_CORRIDOR = getZoneBounds('minus2-corridor')

// Faces intérieures des murs. Les murs percés (Sud : escalier, Nord :
// couloir) sont épais : leur face avance d'une demi-épaisseur
const HALF_WALL = WALL_THICKNESS / 2
export const HUB_FACE = {
  west: MINUS2_HUB.minX,
  east: MINUS2_HUB.maxX,
  south: MINUS2_HUB.minZ + HALF_WALL,
  north: MINUS2_HUB.maxZ - HALF_WALL,
}

// Ouvertures (constantes de module, voir RoomShell)
export const STAIRWELL_WIDTH = 1.6
export const STAIRWELL_OPENING = { from: MINUS2_OFFSET.x - STAIRWELL_WIDTH / 2, to: MINUS2_OFFSET.x + STAIRWELL_WIDTH / 2 }
export const CORRIDOR_OPENING = {
  from: MINUS2_CORRIDOR_X - MINUS2_CORRIDOR_WIDTH / 2,
  to: MINUS2_CORRIDOR_X + MINUS2_CORRIDOR_WIDTH / 2,
}

// Armoire technique : dos au mur Ouest, portes ouvertes vers la salle
export const CABINET = {
  x: HUB_FACE.west + 0.03 + 0.25, // centre (profondeur 0,5 m)
  z: MINUS2_HUB.minZ + 3.2,
  width: 1.0, // le long du mur (Z)
  depth: 0.5,
  height: 1.9,
  // Hauteur des étagères (depuis le sol) ; les lampes sont sur celle du
  // milieu, à hauteur des mains
  shelves: [0.12, 0.55, 1.05, 1.5],
  lampShelf: 2,
}

// Établi avec le carton de piles (recharge de la lampe), contre le mur
// Ouest, plus près du couloir
export const WORKBENCH = {
  x: HUB_FACE.west + 0.03 + 0.3,
  z: MINUS2_HUB.minZ + 5.2,
  width: 1.3, // le long du mur (Z)
  depth: 0.6,
  height: 0.9,
}

// Tableau en liège, mur Est, face à l'armoire
export const CORK_BOARD = {
  x: HUB_FACE.east - 0.03,
  z: MINUS2_HUB.minZ + 4,
  centerY: FLOOR_Y + 1.6,
  width: 2.0,
  height: 1.2,
}

// Lampes murales (même modèle grillagé que les poolrooms) : position contre
// le mur, orientation vers la salle (le modèle regarde vers +Z à yaw 0).
// Quatre lampes en carré : deux par mur latéral, vers les extrémités, pour
// un éclairage régulier de toute la salle
export const HUB_LAMP_Y = FLOOR_Y + 2.35
const LAMP_END_GAP = 1.5 // distance aux murs Sud et Nord
export const HUB_LAMPS = [
  { x: HUB_FACE.west, z: MINUS2_HUB.minZ + LAMP_END_GAP, yaw: Math.PI / 2, flicker: false },
  { x: HUB_FACE.west, z: MINUS2_HUB.maxZ - LAMP_END_GAP, yaw: Math.PI / 2, flicker: false },
  { x: HUB_FACE.east, z: MINUS2_HUB.minZ + LAMP_END_GAP, yaw: -Math.PI / 2, flicker: true },
  { x: HUB_FACE.east, z: MINUS2_HUB.maxZ - LAMP_END_GAP, yaw: -Math.PI / 2, flicker: false },
]

// Couloir de test : cartons le long des murs (pour voir le faisceau), des
// piles au fond
export const CORRIDOR_BOXES = [
  { x: MINUS2_CORRIDOR.minX + 0.35, z: MINUS2_CORRIDOR.minZ + 6, yaw: 0.2, size: 0.55 },
  { x: MINUS2_CORRIDOR.maxX - 0.4, z: MINUS2_CORRIDOR.minZ + 11.5, yaw: -0.4, size: 0.6 },
  { x: MINUS2_CORRIDOR.minX + 0.4, z: MINUS2_CORRIDOR.minZ + 17, yaw: 0.9, size: 0.5 },
]
export const CORRIDOR_BATTERY = { id: 'corridor-end', x: MINUS2_CORRIDOR_X + 0.3, z: MINUS2_CORRIDOR.maxZ - 1.2 }
