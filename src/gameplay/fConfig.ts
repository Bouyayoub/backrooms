import { FLOOR_Y, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'
import { createVentDuct, grilleOn, type WallFaces } from './ventDuct'

// SALLE F du niveau -1 : la Grande Bonde, finale des poolrooms. Ouverte dès
// le départ. Un grand bassin entouré de quais ; au fond, un tunnel rond
// noyé, bouché par une hélice qui tourne : la sortie vers le niveau -2.
//
// Deux choses à régler, une par branche :
// - la POMPE PRINCIPALE (quai Est, côté de l'aile A) n'a du courant
//   qu'une fois le générateur de A3 reparti (isA3Solved). Tenue, elle vide
//   le bassin jusqu'au SEUIL : la bouche du tunnel émerge en partie. Son
//   moteur est bruyant, juste sous une grille du conduit : l'Entité 66
//   vient voir, il faut lâcher et se taire pendant qu'elle fixe la salle ;
// - la PASSERELLE (quai Ouest, côté de l'aile B) se déploie une fois le
//   capteur de B3 éclairé (isB3Solved). Elle mène à l'îlot, où un levier
//   coupe l'hélice (un « clang » : à faire quand l'Entité ne fixe pas).
// Puis on descend de l'îlot à l'échelle et on traverse à la nage l'eau
// restante jusqu'au tunnel : l'Ombre aquatique sort de la Bonde.
// Tant que l'hélice tourne, elle aspire vers ses pales (mortel).
// Dans le tunnel, un escalier descend dans le brouillard : le traverser
// mène au niveau -2 (fondu au noir).
//
// Repère local : u le long de X depuis minX, v le long de Z depuis minZ
// (v = 0 : mur de l'arche, côté hub ; v = 20 : mur du fond). Le côté Est
// (+X, u grand) est à gauche en entrant, comme l'aile A.

export const F_ROOM = getZoneBounds('minus1-final')
const HALF_WALL = WALL_THICKNESS / 2

export function fAt(u: number, v: number) {
  return { x: F_ROOM.minX + u, z: F_ROOM.minZ + v }
}
export function fRect(u0: number, u1: number, v0: number, v1: number): ZoneBounds {
  return { minX: F_ROOM.minX + u0, maxX: F_ROOM.minX + u1, minZ: F_ROOM.minZ + v0, maxZ: F_ROOM.minZ + v1 }
}

// --- Bassin, îlot, Bonde
export const F_BOTTOM_Y = FLOOR_Y - 4.5
export const F_BASIN = fRect(2.5, 17.5, 3, 15)
export const F_BASIN_CENTER = fAt(10, 9)
// L'îlot, au milieu : le levier de l'hélice. Entouré d'un muret trop haut
// pour s'y hisser depuis l'eau : on n'y accède que par la passerelle. On en
// repart en sautant par-dessus le muret, dans l'eau
export const F_ISLAND = fRect(8.5, 11.5, 8, 11)
export const F_ISLAND_WALL_HEIGHT = 0.7
export const F_ISLAND_WALL_THICKNESS = 0.2
// La Bonde : la grande évacuation du bassin, un trou noir sous une grille
// au fond, devant l'îlot. Repaire de l'Ombre
export const F_BONDE = { ...fAt(10, 5.2), radius: 1.3 }

// --- Niveau de l'eau (hauteur de la surface)
export const F_START_LEVEL = FLOOR_Y - 0.25
// Seuil : la pompe ne vide pas plus bas. Il reste 1,5 m d'eau (on y nage)
export const F_THRESHOLD_LEVEL = FLOOR_Y - 3
export const F_LEVEL_SPEED = 0.25
// L'Ombre n'est dans le bassin que s'il est assez profond pour nager
export const F_SHADOW_DEPTH = 1.3

// --- Tunnel : sous le quai du fond, dans l'axe de la salle
export const F_TUNNEL_X0 = F_ROOM.minX + 8.4
export const F_TUNNEL_X1 = F_ROOM.minX + 11.6
export const F_TUNNEL_X = (F_TUNNEL_X0 + F_TUNNEL_X1) / 2
export const F_TUNNEL = fRect(8.4, 11.6, 15, 20)
export const F_TUNNEL_RADIUS = 1.6
export const F_TUNNEL_AXIS_Y = FLOOR_Y - 2.6
export const F_TUNNEL_TOP_Y = F_TUNNEL_AXIS_Y + F_TUNNEL_RADIUS
export const F_TUNNEL_BOTTOM_Y = F_TUNNEL_AXIS_Y - F_TUNNEL_RADIUS
// Bouche (dans la paroi du bassin), rampe qui sort de l'eau, palier sec
// (juste au-dessus du seuil), escalier qui descend
export const F_MOUTH_Z = F_ROOM.minZ + 15
export const F_TUNNEL_FLOOR_Y = FLOOR_Y - 2.9
export const F_TUNNEL_RAMP = fRect(8.4, 11.6, 15, 16.6)
export const F_TUNNEL_FLAT = fRect(8.4, 11.6, 16.6, 18.2)
// L'eau entre dans le tunnel jusqu'en haut de la rampe
export const F_TUNNEL_WATER = fRect(8.4, 11.6, 15, 16.6)
export const F_STAIRS = fRect(8.9, 11.1, 18.2, 19.8)
export const F_STAIRS_BOTTOM_Y = FLOOR_Y - 3.6
export const F_STAIR_STEPS = 4
// En remontant du niveau -2 : sur le palier sec, dos à l'escalier
export const F_RETURN = { x: F_TUNNEL_X, z: F_ROOM.minZ + 17.7, yaw: 0, feetY: F_TUNNEL_FLOOR_Y }
// Hélice : dans le tunnel, juste après la rampe
export const F_PROPELLER = { x: F_TUNNEL_X, z: F_ROOM.minZ + 17, y: F_TUNNEL_AXIS_Y, radius: 1.4 }
// Aspiration vers l'hélice : un nageur à moins de tant (m) de la bouche
export const F_PROPELLER_PULL_RANGE = 3.5
// Happé : dans le tunnel au-delà de cette ligne (z), ou plaqué contre la
// bouche (à moins de F_PROPELLER_GRAB_RANGE de son centre, vue de dessus)
export const F_PROPELLER_DEATH_Z = F_ROOM.minZ + 16.5
export const F_PROPELLER_GRAB_RANGE = 1.3

// --- Brouillard de l'escalier : on voit les 2-3 premières marches, puis il
// bouche tout ; le traverser déclenche le passage au niveau -2
export const F_FOG_Z = F_ROOM.minZ + 19
export const F_FOG_DEPTH = 0.8
export const F_TRANSITION_Z = F_ROOM.minZ + 19.35

// --- Quais : passerelle (Ouest), pompe (Est)
// Passerelle à deux volets basculants (pont-levis) : relevés au départ,
// abaissés quand B3 est résolue
export const F_BRIDGE = fRect(2.5, 8.5, 8.8, 10.2)
export const F_BRIDGE_DECK_Y = FLOOR_Y
export const F_BRIDGE_DEPLOY_TIME = 4
export const F_PUMP_BUTTON = fAt(18.7, 9.5)
// Moteur contre le mur Est (son câble y arrive)
export const F_PUMP_MOTOR = fAt(19.35, 7.2)
export const F_CONTROL_DISTANCE = 1.2
// Le moteur fait du bruit (pour l'Entité) toutes les tant de secondes
export const F_PUMP_NOISE_EVERY = 0.7
// Levier de l'hélice, sur l'îlot, tourné vers la passerelle (Ouest)
export const F_LEVER = fAt(10.9, 9.5)

// Échelles : direction du bord vers l'eau
export const F_LADDERS = [
  { id: 'minus1-f-ladder-south', ...fAt(6, 3), outward: { x: 0, z: 1 } },
  { id: 'minus1-f-ladder-east', ...fAt(17.5, 12.6), outward: { x: -1, z: 0 } },
  { id: 'minus1-f-ladder-west', ...fAt(2.5, 5.5), outward: { x: 1, z: 0 } },
]

// Voyants au-dessus du tunnel, sur le mur du fond : pompe à gauche en
// entrant (côté A, Est), passerelle à droite (côté B, Ouest)
export const F_INDICATOR_Y = FLOOR_Y + 2.7
export const F_PUMP_INDICATOR = fAt(12.2, 20)
export const F_BRIDGE_INDICATOR = fAt(7.8, 20)

// --- Conduit et Entité 66 ----------------------------------------------------
// Faces intérieures des murs (le mur Sud, percé de l'arche, est épais)
export const F_WALL_FACES: WallFaces = {
  west: F_ROOM.minX,
  east: F_ROOM.maxX,
  south: F_ROOM.minZ + HALF_WALL,
  north: F_ROOM.maxZ,
}
export const F_DUCT = createVentDuct(F_WALL_FACES, [
  grilleOn(F_WALL_FACES, 'south', F_ROOM.minX + 4.5),
  grilleOn(F_WALL_FACES, 'south', F_ROOM.minX + 15.5),
  // Juste au-dessus de la pompe
  grilleOn(F_WALL_FACES, 'east', F_ROOM.minZ + 9.5),
  grilleOn(F_WALL_FACES, 'east', F_ROOM.minZ + 16),
  grilleOn(F_WALL_FACES, 'north', F_ROOM.minX + 16),
  // Au-dessus du tunnel
  grilleOn(F_WALL_FACES, 'north', F_ROOM.minX + 10),
  grilleOn(F_WALL_FACES, 'north', F_ROOM.minX + 4),
  grilleOn(F_WALL_FACES, 'west', F_ROOM.minZ + 16),
  // Au départ de la passerelle
  grilleOn(F_WALL_FACES, 'west', F_ROOM.minZ + 9.5),
])
// Rayon de mise à mort : le levier de l'îlot est à 8,4 m de la grille la
// plus proche (mur Est) ; à 9 m, le couper pendant qu'elle fixe la salle tue
export const F_ENTITY_KILL_RADIUS = 9

function inside(b: ZoneBounds, x: number, z: number) {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
}

// Bruits que l'Entité entend : ceux des quais et de l'îlot. L'eau du bassin
// et le tunnel sont le domaine de l'Ombre : elle ne les entend pas
export function isHeardByFEntity(x: number, z: number) {
  if (!inside(F_ROOM, x, z)) return false
  if (inside(F_TUNNEL, x, z)) return false
  return !inside(F_BASIN, x, z) || inside(F_ISLAND, x, z)
}

export function isInF(x: number, z: number) {
  return inside(F_ROOM, x, z)
}
