import { ROOM_HEIGHT, WALL_THICKNESS } from '../scene/dimensions'
import { getZoneBounds, MIRROR_CENTER_X, MIRROR_DOOR_Z, MIRROR_MEMORY_OPENING_WIDTH } from '../scene/zoneConfig'
import { CANDIDATE_COUNT, LAYOUT_SET_COUNT, MEMORY_SLOTS, OBJECT_KIND_COUNT, seededRandom } from './mirrorState'

export { MIRROR_DOOR_Z, CANDIDATE_COUNT }

export const FLOOR_Y = -ROOM_HEIGHT / 2
const CHOICE_ROOM = getZoneBounds('mirror-room')
const MEMORY_A = getZoneBounds('mirror-memory-a')

// --- Les 10 sortes d'objets --------------------------------------------------
// Modèles de public/models/props/ (Sketchfab, licences libres). Chacun est
// ramené à une hauteur réaliste (`height`, en mètres) ; `uprightX` redresse
// un modèle exporté couché (rotation autour de X, en radians).

export const MIRROR_OBJECT_KINDS: { name: string; model: string; height: number; uprightX?: number }[] = [
  { name: 'chaise', model: '/models/props/chair.glb', height: 0.95 },
  { name: 'cône de chantier', model: '/models/props/traffic_cone.glb', height: 0.5 },
  { name: 'extincteur', model: '/models/props/fire_extinguisher.glb', height: 0.55 },
  { name: 'seau', model: '/models/props/bucket.glb', height: 0.32 },
  // Modélisée à plat (accrochée au mur) : posée debout contre rien, un peu
  // inclinée vers l'arrière comme appuyée
  { name: 'horloge', model: '/models/props/wall_clock.glb', height: 0.38, uprightX: -Math.PI / 2 + 0.25 },
  { name: 'radio', model: '/models/props/radio.glb', height: 0.38 },
  { name: 'plante', model: '/models/props/potted_plant.glb', height: 0.45 },
  { name: 'poubelle', model: '/models/props/trash_can.glb', height: 0.45 },
  { name: 'carton', model: '/models/props/cardboard_box.glb', height: 0.38 },
  { name: 'lampe de bureau', model: '/models/props/desk_lamp.glb', height: 0.45 },
]
if (MIRROR_OBJECT_KINDS.length !== OBJECT_KIND_COUNT) {
  throw new Error('MIRROR_OBJECT_KINDS doit contenir OBJECT_KIND_COUNT sortes')
}

// --- Salle du choix -------------------------------------------------------------
// 4 socles en colonne, chacun encadré par DEUX plaques face à face (une côté
// ouest, une côté est) : les deux joueurs désignent un objet en se plaçant
// chacun sur une des plaques de son socle.

// Table de chevet ("Painted Wooden Nightstand", Poly Haven, voir
// CREDITS.md) : 0,5 m de côté, à peine plus haute que l'originale (0,62 m)
export const PEDESTAL_SIZE = 0.5
export const PEDESTAL_HEIGHT = 0.7
export const PEDESTAL_MODEL_PATH = '/models/props/nightstand.glb'
const PEDESTAL_X = MIRROR_CENTER_X + 1.5
const PEDESTAL_SPACING = 2.5
const ANSWER_PLATE_OFFSET = 1
export const CHOICE_PEDESTALS = Array.from({ length: CANDIDATE_COUNT }, (_, i) => ({
  x: PEDESTAL_X,
  z: MIRROR_DOOR_Z + (i - (CANDIDATE_COUNT - 1) / 2) * PEDESTAL_SPACING,
}))
export const ANSWER_PLATE_PAIRS = CHOICE_PEDESTALS.map((pedestal) => ({
  west: { x: pedestal.x - ANSWER_PLATE_OFFSET, z: pedestal.z },
  east: { x: pedestal.x + ANSWER_PLATE_OFFSET, z: pedestal.z },
}))

// Porte de sortie (mur est) et gyrophares de l'alarme de part et d'autre,
// au-dessus (fixés sur la face du mur épais : haut du gyrophare à BEACON_Y)
export const MIRROR_DOOR_X = CHOICE_ROOM.maxX
export const MIRROR_DOOR_WIDTH = 1.2
export const MIRROR_DOOR_HEIGHT = 2.2
export const BEACON_WALL_X = CHOICE_ROOM.maxX - WALL_THICKNESS / 2
export const BEACON_Y = FLOOR_Y + 2.75
export const BEACON_OFFSET_Z = 1.1

// --- Salles de mémoire ----------------------------------------------------------
// Une plaque au centre (signalée par un panneau, la salle étant noire), et
// MEMORY_SLOTS objets posés au sol. La salle B est le miroir exact de A.

export type LayoutSpot = { x: number; z: number; yaw: number }

const A_PLATE = { x: MIRROR_CENTER_X, z: (MEMORY_A.minZ + MEMORY_A.maxZ) / 2 + 0.3 }
// Symétrie par rapport à l'axe de la salle du choix (z = MIRROR_DOOR_Z)
const mirrorZ = (z: number) => 2 * MIRROR_DOOR_Z - z

export const MEMORY_PLATES = {
  a: A_PLATE,
  b: { x: A_PLATE.x, z: mirrorZ(A_PLATE.z) },
}

// LAYOUT_SET_COUNT dispositions possibles, tirées une fois pour toutes (graine
// fixe : identiques à chaque partie et chez les deux joueurs). Contraintes :
// assez loin des murs, de la plaque, du passage d'entrée, et les uns des
// autres pour ne jamais se chevaucher (la chaise, le plus gros objet, fait
// ~50 cm de côté).
const WALL_MARGIN = 0.7
const MIN_OBJECT_SPACING = 1.3
const PLATE_CLEARANCE = 1.3
const ENTRY_HALF_WIDTH = MIRROR_MEMORY_OPENING_WIDTH / 2 + 0.5
const ENTRY_DEPTH = 2

function isFreeSpot(x: number, z: number, placed: LayoutSpot[]) {
  if (Math.hypot(x - A_PLATE.x, z - A_PLATE.z) < PLATE_CLEARANCE) return false
  if (Math.abs(x - MIRROR_CENTER_X) < ENTRY_HALF_WIDTH && z < MEMORY_A.minZ + ENTRY_DEPTH) return false
  return placed.every((spot) => Math.hypot(x - spot.x, z - spot.z) >= MIN_OBJECT_SPACING)
}

function buildLayouts(): LayoutSpot[][] {
  const random = seededRandom(7)
  const layouts: LayoutSpot[][] = []
  while (layouts.length < LAYOUT_SET_COUNT) {
    const placed: LayoutSpot[] = []
    for (let attempt = 0; attempt < 500 && placed.length < MEMORY_SLOTS; attempt++) {
      const x = MEMORY_A.minX + WALL_MARGIN + random() * (MEMORY_A.maxX - MEMORY_A.minX - 2 * WALL_MARGIN)
      const z = MEMORY_A.minZ + WALL_MARGIN + random() * (MEMORY_A.maxZ - MEMORY_A.minZ - 2 * WALL_MARGIN)
      if (isFreeSpot(x, z, placed)) placed.push({ x, z, yaw: random() * Math.PI * 2 })
    }
    // Disposition incomplète (trop serrée) : on en tire une autre
    if (placed.length === MEMORY_SLOTS) layouts.push(placed)
  }
  return layouts
}

const A_LAYOUTS = buildLayouts()
export const MEMORY_LAYOUTS = {
  a: A_LAYOUTS,
  b: A_LAYOUTS.map((layout) => layout.map((spot) => ({ x: spot.x, z: mirrorZ(spot.z), yaw: Math.PI - spot.yaw }))),
}

// Plaques (mémoire et réponse) : même modèle que celles du sas (voir
// PressurePlateModel), rayon de détection
export const MIRROR_PLATE_RADIUS = 0.6

// Panneau "plaque de pression" flottant au-dessus des plaques de mémoire
export const PLATE_LABEL_HEIGHT = 1.6
