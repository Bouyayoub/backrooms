import { FLOOR_Y } from '../scene/dimensions'
import { getZoneBounds, type ZoneBounds } from '../scene/zoneConfig'

// SALLE A3 du niveau -1 : la salle des tuyaux. On entre en haut, sur une
// mezzanine (arche venant du quai de A2). Deux larges tuyaux d'eau y
// commencent en tunnel droit, posés au sol, puis plongent par un coude
// arrondi jusqu'au contrebas (3 m plus bas), où un second coude les remet à
// l'horizontale. On s'y laisse glisser (E) ; expulsé à la sortie, le joueur
// glisse encore au sol et heurte un interrupteur à clapet contre le mur.
// Les deux clapets enclenchés à moins de A3_SYNC_WINDOW_MS d'écart : le
// circuit se ferme, le voyant passe au vert, la pompe principale redémarre.
// Sinon on remonte par l'escalier et on recommence (pas de mort).
//
// La glissade dure toujours le même temps : se synchroniser, c'est sauter
// dans son tuyau en même temps que l'autre.
//
// Repère local : u le long de X depuis minX (côté A2), v le long de Z
// depuis minZ (côté ascenseur).

export const A3 = getZoneBounds('minus1-a3')

export function a3At(u: number, v: number) {
  return { x: A3.minX + u, z: A3.minZ + v }
}
export function a3Rect(u0: number, u1: number, v0: number, v1: number): ZoneBounds {
  return { minX: A3.minX + u0, maxX: A3.minX + u1, minZ: A3.minZ + v0, maxZ: A3.minZ + v1 }
}

// --- Niveaux
export const A3_TOP_Y = FLOOR_Y
export const A3_PIT_Y = FLOOR_Y - 3

// --- Emprises : mezzanine au fond (côté maxZ, 4 m), contrebas côté minZ
const EDGE_V = 5.6
const DEPTH_V = 9.6
export const A3_MEZZANINE = a3Rect(0, 10, EDGE_V, DEPTH_V)
export const A3_PIT = a3Rect(0, 10, 0, EDGE_V)
export const A3_EDGE_Z = A3.minZ + EDGE_V
// Escalier du contrebas vers la mezzanine, le long du mur maxX
export const A3_STAIRS = a3Rect(8.6, 10, 0.6, EDGE_V)

// --- Tuyaux
export const A3_PIPE_RADIUS = 0.6
// Axe du tuyau, vu de côté (v, hauteur y du centre), de la bouche à la
// sortie. Construit tronçon par tronçon, chacun avec un angle de descente :
// tunnel droit sur la mezzanine, coude (rayon BEND_RADIUS) jusqu'à
// SLOPE_ANGLE, pente droite, coude de retour à l'horizontale, sortie.
const MOUTH_V = 8.4
const OUTLET_V = 2.4
const BEND_RADIUS = 1
const SLOPE_ANGLE = Math.PI / 3
const DROP = A3_TOP_Y - A3_PIT_Y
const STRAIGHT_TOP = MOUTH_V - EDGE_V
const BEND_LENGTH = BEND_RADIUS * SLOPE_ANGLE
const BEND_DROP = BEND_RADIUS * (1 - Math.cos(SLOPE_ANGLE))
const SLOPE_LENGTH = (DROP - 2 * BEND_DROP) / Math.sin(SLOPE_ANGLE)
const BEND_RUN = BEND_RADIUS * Math.sin(SLOPE_ANGLE)
const BOTTOM_START_V = EDGE_V - 2 * BEND_RUN - SLOPE_LENGTH * Math.cos(SLOPE_ANGLE)
const STRAIGHT_BOTTOM = BOTTOM_START_V - OUTLET_V

export type PipeSample = { s: number; v: number; y: number; angle: number }
const STEP = 0.05

function buildPipePath(): PipeSample[] {
  const pieces: { length: number; angle: (t: number) => number }[] = [
    { length: STRAIGHT_TOP, angle: () => 0 },
    { length: BEND_LENGTH, angle: (t) => SLOPE_ANGLE * t },
    { length: SLOPE_LENGTH, angle: () => SLOPE_ANGLE },
    { length: BEND_LENGTH, angle: (t) => SLOPE_ANGLE * (1 - t) },
    { length: STRAIGHT_BOTTOM, angle: () => 0 },
  ]
  const samples: PipeSample[] = []
  let s = 0
  let v = MOUTH_V
  let y = A3_TOP_Y + A3_PIPE_RADIUS
  samples.push({ s, v, y, angle: 0 })
  for (const piece of pieces) {
    const count = Math.max(1, Math.round(piece.length / STEP))
    const ds = piece.length / count
    for (let i = 1; i <= count; i++) {
      // Angle au milieu du petit pas (intégration plus juste dans les coudes)
      const angle = piece.angle((i - 0.5) / count)
      v -= Math.cos(angle) * ds
      y -= Math.sin(angle) * ds
      s += ds
      samples.push({ s, v, y, angle: piece.angle(i / count) })
    }
  }
  return samples
}

// Commun aux deux tuyaux (seul x change)
export const A3_PIPE_PATH = buildPipePath()
export const A3_PIPE_LENGTH = A3_PIPE_PATH[A3_PIPE_PATH.length - 1].s
// Longueur du tunnel droit sur la mezzanine (pour les brides)
export const A3_PIPE_BEND_START = STRAIGHT_TOP

// Point de l'axe à l'abscisse curviligne s (interpolé ; au-delà de la
// sortie, prolongé à l'horizontale)
export function samplePipe(s: number): PipeSample {
  const path = A3_PIPE_PATH
  if (s <= 0) return path[0]
  const last = path[path.length - 1]
  if (s >= last.s) return { s, v: last.v - (s - last.s), y: last.y, angle: 0 }
  const index = Math.min(path.length - 2, Math.floor(s / STEP))
  let i = index
  while (i > 0 && path[i].s > s) i--
  while (i < path.length - 2 && path[i + 1].s < s) i++
  const a = path[i]
  const b = path[i + 1]
  const t = (s - a.s) / (b.s - a.s)
  return { s, v: a.v + (b.v - a.v) * t, y: a.y + (b.y - a.y) * t, angle: a.angle + (b.angle - a.angle) * t }
}

// Abscisse curviligne du point de l'axe à cette distance v du mur minZ (v
// diminue tout le long du tuyau : une seule réponse)
export function pipeSAtV(v: number) {
  const path = A3_PIPE_PATH
  if (v >= path[0].v) return 0
  const last = path[path.length - 1]
  if (v <= last.v) return last.s + (last.v - v)
  let lo = 0
  let hi = path.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (path[mid].v > v) lo = mid
    else hi = mid
  }
  const a = path[lo]
  const b = path[hi]
  return a.s + ((a.v - v) / (a.v - b.v)) * (b.s - a.s)
}

export const A3_PIPES = [3, 7].map((u, index) => {
  const x = A3.minX + u
  return {
    index,
    x,
    // Où se tenir pour entrer (devant la bouche, face au tunnel : -Z)
    stand: { x, z: A3.minZ + MOUTH_V + 0.55 },
    // Où l'on s'arrête, juste devant le clapet
    landing: { x, z: A3.minZ + 0.75 },
    // Clapet, sur le mur minZ
    flap: { x, z: A3.minZ },
  }
})
export type A3Pipe = (typeof A3_PIPES)[number]
export const A3_PIPE_MOUTH_Z = A3.minZ + MOUTH_V
export const A3_PIPE_OUTLET_Z = A3.minZ + OUTLET_V

// --- Interrupteurs et circuit
// Écart maximal entre les deux clapets pour fermer le circuit
export const A3_SYNC_WINDOW_MS = 300
// Un clapet enclenché seul reste allumé ce temps-là avant de retomber
export const A3_FLAP_HOLD_MS = 1200
// Voyant du circuit, au milieu du mur minZ, au-dessus des clapets
export const A3_LAMP = { ...a3At(5, 0), y: A3_PIT_Y + 2.4 }

// Générateur, dans le coin minX / minZ du contrebas (côté long le long de X)
export const A3_GENERATOR = a3At(1, 1.05)
export const A3_GENERATOR_SIZE = { x: 1.36, z: 0.94 }

// Debug : un joueur fantôme glisse dans l'autre tuyau en même temps (touche
// de debug A, voir PoolRoomA3)

