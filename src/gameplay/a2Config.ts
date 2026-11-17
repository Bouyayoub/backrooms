import { FLOOR_Y } from '../scene/dimensions'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'
import { POOL_ARCH } from '../scene/poolConfig'
import type { WallOpening } from '../scene/RoomShell'

// SALLE A2 du niveau -1 : la salle des vannes. Une grande cuve entre deux
// bords : le balcon d'entrée (côté A1, avec la cabine vitrée des commandes et
// la pompe) et le quai du fond (côté A3), plus bas que le sol, fermé par une
// grille. Le niveau de l'eau se règle depuis la cabine : la vanne
// d'arrivée la remplit, la pompe la vide (les deux à maintenir).
//
// 1. On vide la cuve, on descend à l'échelle et on tourne la vanne du fond :
//    la grille du quai s'abaisse.
// 2. On remplit : le nageur remonte avec l'eau. Le quai n'est accessible à
//    la nage que dans une fenêtre de niveau étroite, juste sous la bouche de
//    filtration.
// 3. Trop haut : la bouche aspire les nageurs et la cuve se vide d'un coup
//    (on perd seulement du temps).
//
// Repère local : u le long de X depuis minX (côté A1), v le long de Z depuis
// minZ (côté ascenseur).

export const A2 = getZoneBounds('minus1-a2')

export function a2At(u: number, v: number) {
  return { x: A2.minX + u, z: A2.minZ + v }
}
export function a2Rect(u0: number, u1: number, v0: number, v1: number): ZoneBounds {
  return { minX: A2.minX + u0, maxX: A2.minX + u1, minZ: A2.minZ + v0, maxZ: A2.minZ + v1 }
}

// --- Arches (2,5 m de large, comme dans tout le niveau -1)
const ARCH_WIDTH = 2.5
function archAt(center: number): WallOpening {
  return { from: center - ARCH_WIDTH / 2, to: center + ARCH_WIDTH / 2, arch: POOL_ARCH }
}
// Entrée depuis A1 : face au palier du fond de A1 (son coin minZ / maxX)
export const A2_ENTRY_ARCH = archAt(A2.minZ + 2.3)
// Sortie vers A3 : au bout du quai, en haut de son escalier
export const A2_EXIT_ARCH = archAt(A2.minZ + 7.3)

// --- Hauteurs
export const A2_BOTTOM_Y = FLOOR_Y - 4
// Quai du fond : 80 cm sous le sol
export const A2_DOCK_Y = FLOOR_Y - 0.8

// --- Emprises (u, v) : salle de 10 × 9 m
const BALCONY_EDGE_U = 3
const DOCK_EDGE_U = 7.4
export const A2_BALCONY = a2Rect(0, BALCONY_EDGE_U, 0, 9)
export const A2_TANK = a2Rect(BALCONY_EDGE_U, DOCK_EDGE_U, 0, 9)
export const A2_DOCK = a2Rect(DOCK_EDGE_U, 10, 0, 9)
// Escalier du quai vers l'arche de A3, puis palier au niveau du sol
export const A2_DOCK_STAIRS = a2Rect(8.4, 10, 2.6, 5.6)
export const A2_DOCK_LANDING = a2Rect(8.4, 10, 5.6, 9)

// --- Niveau de l'eau (hauteur monde de la surface)
// Cuve vide : l'eau est au fond
export const A2_EMPTY_LEVEL = A2_BOTTOM_Y
// Au départ : haute, mais la grille du quai est fermée
export const A2_START_LEVEL = FLOOR_Y - 1.25
// Au-delà, la bouche de filtration aspire (et la cuve se vide). On peut se
// hisser sur le quai dès que l'eau est à 57 cm sous son bord (rebord à
// 1,9 m au plus au-dessus des pieds du nageur, voir CLIMB_MAX), soit
// FLOOR_Y - 1,37 : la fenêtre ne fait que ~27 cm (moins d'une seconde)
export const A2_SUCTION_LEVEL = FLOOR_Y - 1.1
// Vitesse de montée / descente quand on tient la vanne ou la pompe (m/s) :
// la fenêtre du quai passe en moins d'une seconde, on peut la dépasser
export const A2_LEVEL_SPEED = 0.3
// Vidange automatique après l'aspiration (m/s)
export const A2_PURGE_SPEED = 0.8

// --- Bouche de filtration : sur la paroi maxZ de la cuve, au milieu,
// centrée un peu au-dessus du niveau d'aspiration
export const A2_SUCTION_MOUTH = { ...a2At((BALCONY_EDGE_U + DOCK_EDGE_U) / 2, 9), y: A2_SUCTION_LEVEL + 0.2, radius: 0.5 }
// Vitesse à laquelle les nageurs sont tirés vers la bouche (m/s)
export const A2_SUCTION_PULL = 1.4

// --- Grille du quai : le long de son bord, sur toute la longueur
export const A2_GRATE_U = DOCK_EDGE_U + 0.08
export const A2_GRATE_HEIGHT = 1.3

// --- Vanne du fond (volant debout, celui de l'énigme 3)
export const A2_BOTTOM_VALVE = a2At(5.6, 4.5)
export const A2_VALVE_HEIGHT = 1.05
export const A2_VALVE_INTERACT_DISTANCE = 1.6

// --- Échelle : du balcon au fond, face à l'arche d'entrée
export const A2_LADDER = { ...a2At(BALCONY_EDGE_U, 2.3), outward: { x: 1, z: 0 } }

// --- Cabine vitrée sur le balcon, face à la cuve ; son entrée (sans porte)
// regarde l'arche d'entrée
export const A2_CABIN = a2Rect(0.35, 2.75, 4.4, 8.6)
export const A2_CABIN_HEIGHT = 2.5
// Entrée sur le côté minZ, en u
export const A2_CABIN_DOOR = { from: 1.0, to: 2.0 }

// Commandes, contre la vitre côté cuve
export const A2_FILL_VALVE = a2At(2.4, 5.3)
export const A2_PUMP_BUTTON = a2At(2.4, 7.6)
export const A2_CONTROL_DISTANCE = 1.1

// Moteur de la pompe, sur le balcon contre le mur minZ, et son tuyau qui
// plonge dans la cuve
export const A2_PUMP_MOTOR = a2At(1.8, 0.55)
// Arrivée d'eau : bouche de tuyau au bord du balcon, devant la cabine
export const A2_FILL_SPOUT = { ...a2At(BALCONY_EDGE_U + 0.3, 6.5), y: FLOOR_Y - 0.3 }
