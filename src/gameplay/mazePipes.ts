import { MAZE_CELL, MAZE_COLS, MAZE_ENTRANCE_COL, MAZE_ORIGIN, MAZE_ROWS, MAZE_WALL } from '../scene/zoneConfig'
import { FLOOR_Y, ROOM_HEIGHT } from '../scene/dimensions'
import { seededRandom } from './mirrorState'
import { isOpen, mazeWallBoxes, type Direction, type Maze, type WallBox } from './mazeConfig'

// LES TUYAUX DU LABYRINTHE DU -2 (calcul pur, sans 3D ; rendu : MazePipes).
// Tirés de la graine du labyrinthe : les deux joueurs ont les mêmes.
//
// 1. Tuyaux de plafond : quelques lignes qui traversent tout le
//    labyrinthe sous le plafond, d'un mur extérieur à l'autre, en passant à
//    travers les murs (avec un collier de scellement à chaque traversée).
// 2. Tuyaux le long des murs : sur des faces de murs au hasard, en bas
//    (près du sol) ou en haut. À un bout libre (mur qui s'arrête), le tuyau
//    tourne et part dans le sol ou le plafond.
// 3. Passages accroupis : un faisceau de tuyaux en travers d'un passage
//    entre deux cases, dont le plus bas est à CROUCH_CLEARANCE du sol. On
//    ne passe dessous qu'accroupi (obstacle en hauteur, voir colliders).
//    Jamais à l'entrée d'une impasse ni à la case d'entrée.

// Hauteur libre sous un passage accroupi (tête accroupie : 1,05 m)
export const CROUCH_CLEARANCE = 1.15
// Profondeur du faisceau (le long du passage), pour l'obstacle en hauteur
export const CROUCH_DEPTH = 1.25
const CROUCH_COUNT = 7
// Écart minimal entre deux passages accroupis (en cases)
const CROUCH_MIN_GAP = 2

const CEILING_ROWS = 3
const CEILING_COLS = 2
// Fuites de vapeur : nombre visé (moins si le labyrinthe manque de colliers
// bien espacés) et écart minimal entre deux fuites
const LEAK_COUNT = 8
const LEAK_MIN_GAP = 6
const WALL_PIPE_SHARE = 0.18 // part des faces de murs qui portent un tuyau

const CEILING_Y = FLOOR_Y + ROOM_HEIGHT

export type Vec3 = [number, number, number]
// Tronçon droit de tuyau (de a à b), avec sa couleur (index dans PIPE_COLORS)
export type PipeSegment = { a: Vec3; b: Vec3; radius: number; color: number }
// Coude (sphère), collier (court cylindre plus large, dans l'axe `axis`)
export type PipeJoint = { at: Vec3; radius: number; color: number }
export type PipeCollar = { at: Vec3; axis: 'x' | 'y' | 'z'; radius: number; length: number; color: number }
// Vanne : volant à `at`, tourné vers `facing` (axe de sa tige, qui part du
// tuyau en `stemFrom`)
export type PipeValve = { at: Vec3; stemFrom: Vec3; facing: 'x' | 'z'; color: number }

// Fuite de vapeur : à un collier (là où un tuyau sort d'un mur), un jet
// qui part dans la direction `dir` (unitaire)
export type PipeLeak = { at: Vec3; dir: Vec3 }

// Passage accroupi : entre la case (c, r) et sa voisine dans `direction`
export type CrouchPassage = { c: number; r: number; direction: Direction; box: WallBox }

export type MazePipes = {
  segments: PipeSegment[]
  joints: PipeJoint[]
  collars: PipeCollar[]
  valves: PipeValve[]
  crouch: CrouchPassage[]
  leaks: PipeLeak[]
}

// Teintes posées sur la texture d'acier rouillé (gris, peinture verte
// écaillée, sombre, rouille) : assombries, seule la lampe les éclaire
export const PIPE_COLORS = ['#8a7f74', '#7c7d78', '#66725f', '#4c4a46', '#8c6f5a']
const COLLAR_COLOR = 3

const lineX = (c: number) => MAZE_ORIGIN.x + c * MAZE_CELL
const lineZ = (r: number) => MAZE_ORIGIN.z + r * MAZE_CELL
const HALF_WALL = MAZE_WALL / 2

const cache = new WeakMap<Maze, MazePipes>()

export function getMazePipes(maze: Maze): MazePipes {
  let pipes = cache.get(maze)
  if (!pipes) {
    pipes = generatePipes(maze)
    cache.set(maze, pipes)
  }
  return pipes
}

// Le passage de la case (c, r) vers `direction` est-il encombré de tuyaux ?
export function isCrouchPassage(maze: Maze, c: number, r: number, direction: Direction) {
  for (const p of getMazePipes(maze).crouch) {
    if (p.c === c && p.r === r && p.direction === direction) return true
    const n = neighbour(p.c, p.r, p.direction)
    if (n.c === c && n.r === r && OPPOSITE[p.direction] === direction) return true
  }
  return false
}

const OPPOSITE: Record<Direction, Direction> = { n: 's', s: 'n', e: 'w', w: 'e' }
function neighbour(c: number, r: number, direction: Direction) {
  if (direction === 'n') return { c, r: r + 1 }
  if (direction === 's') return { c, r: r - 1 }
  if (direction === 'e') return { c: c + 1, r }
  return { c: c - 1, r }
}

function openings(maze: Maze, c: number, r: number) {
  return (['n', 's', 'e', 'w'] as const).filter((d) => isOpen(maze, c, r, d)).length
}

function generatePipes(maze: Maze): MazePipes {
  const random = seededRandom((maze.seed ^ 0x9e3779b9) >>> 0)
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]
  const boxes = mazeWallBoxes(maze)
  const segments: PipeSegment[] = []
  const joints: PipeJoint[] = []
  const collars: PipeCollar[] = []
  const valves: PipeValve[] = []
  // Colliers où une fuite est possible : côté (+1 / -1 le long du tuyau)
  // où le tuyau sort du mur, et face de mur que longe le tuyau (tuyaux
  // muraux : la vapeur part vers le couloir)
  type LeakCandidate = { at: Vec3; axis: 'x' | 'z'; side: 1 | -1; wallNormal?: [number, number] }
  const leakCandidates: LeakCandidate[] = []

  // Colliers aux traversées de murs d'un tuyau droit le long de X ou de Z
  const addWallCollars = (seg: PipeSegment, axis: 'x' | 'z', wallNormal?: [number, number]) => {
    const other = axis === 'x' ? 2 : 0
    const along = axis === 'x' ? 0 : 2
    const from = Math.min(seg.a[along], seg.b[along])
    const to = Math.max(seg.a[along], seg.b[along])
    const across = seg.a[other]
    for (const box of boxes) {
      const [minA, maxA, minO, maxO] =
        axis === 'x' ? [box.minX, box.maxX, box.minZ, box.maxZ] : [box.minZ, box.maxZ, box.minX, box.maxX]
      if (across < minO - seg.radius || across > maxO + seg.radius) continue
      for (const face of [minA, maxA]) {
        if (face <= from + 0.05 || face >= to - 0.05) continue
        const at: Vec3 = [...seg.a]
        at[along] = face
        collars.push({ at, axis, radius: seg.radius * 1.35, length: 0.08, color: COLLAR_COLOR })
        leakCandidates.push({ at, axis, side: face === maxA ? 1 : -1, wallNormal })
      }
    }
  }

  // --- 1. Plafond --------------------------------------------------------------
  const rows = shuffled([...Array(MAZE_ROWS).keys()], random).slice(0, CEILING_ROWS)
  for (const r of rows) {
    const z = lineZ(r) + MAZE_CELL / 2
    const color = pick([0, 1, 4])
    // Un gros et un petit, côte à côte
    const big: PipeSegment = { a: [lineX(0), CEILING_Y - 0.2, z - 0.15], b: [lineX(MAZE_COLS), CEILING_Y - 0.2, z - 0.15], radius: 0.13, color }
    const small: PipeSegment = { a: [lineX(0), CEILING_Y - 0.13, z + 0.2], b: [lineX(MAZE_COLS), CEILING_Y - 0.13, z + 0.2], radius: 0.06, color: pick([1, 2, 3]) }
    for (const seg of [big, small]) {
      segments.push(seg)
      addWallCollars(seg, 'x')
    }
  }
  // Colonnes : plus bas, sous les lignes ; jamais celle de l'entrée (le bout
  // du tuyau dépasserait dans le seuil ouvert)
  const columns = shuffled([...Array(MAZE_COLS).keys()].filter((c) => c !== MAZE_ENTRANCE_COL), random).slice(0, CEILING_COLS)
  for (const c of columns) {
    const x = lineX(c) + MAZE_CELL / 2 + (random() - 0.5) * 0.6
    const seg: PipeSegment = { a: [x, CEILING_Y - 0.48, lineZ(0)], b: [x, CEILING_Y - 0.48, lineZ(MAZE_ROWS)], radius: 0.1, color: pick([2, 3, 4]) }
    segments.push(seg)
    addWallCollars(seg, 'z')
  }

  // --- 2. Le long des murs -----------------------------------------------------
  const insideWall = (x: number, z: number) =>
    boxes.some((b) => x > b.minX + 0.01 && x < b.maxX - 0.01 && z > b.minZ + 0.01 && z < b.maxZ - 0.01)
  const outer = { minX: lineX(0) + HALF_WALL, maxX: lineX(MAZE_COLS) - HALF_WALL, minZ: lineZ(0) + HALF_WALL, maxZ: lineZ(MAZE_ROWS) - HALF_WALL }
  const insideMaze = (x: number, z: number) => x > outer.minX && x < outer.maxX && z > outer.minZ && z < outer.maxZ

  for (const box of boxes) {
    const alongX = box.maxX - box.minX > box.maxZ - box.minZ
    const length = alongX ? box.maxX - box.minX : box.maxZ - box.minZ
    // Pas sur les piliers (les murs d'une seule case font 2,2 m)
    if (length < MAZE_CELL / 2) continue
    // Les deux grandes faces du bloc
    for (const side of [-1, 1] as const) {
      if (random() > WALL_PIPE_SHARE) continue
      const high = random() < 0.55
      const radius = high ? 0.1 : 0.065
      const y = high ? FLOOR_Y + 2.3 : FLOOR_Y + 0.22
      const offset = radius + 0.04
      const color = pick([0, 1, 2, 4])
      const across = alongX ? (side < 0 ? box.minZ - offset : box.maxZ + offset) : side < 0 ? box.minX - offset : box.maxX + offset
      const from = alongX ? box.minX : box.minZ
      const to = alongX ? box.maxX : box.maxZ
      const point = (t: number): [number, number] => (alongX ? [t, across] : [across, t])
      // Face du côté du vide (pas contre le mur extérieur, ni dans un bloc)
      const [mx, mz] = point((from + to) / 2)
      if (!insideMaze(mx, mz) || insideWall(mx, mz)) continue
      const seg: PipeSegment = { a: [0, y, 0], b: [0, y, 0], radius, color }
      const [ax, az] = point(from)
      const [bx, bz] = point(to)
      seg.a = [ax, y, az]
      seg.b = [bx, y, bz]
      segments.push(seg)
      const normal: [number, number] = alongX ? [0, side] : [side, 0]
      addWallCollars(seg, alongX ? 'x' : 'z', normal)
      // Bouts : dans un mur voisin, sinon coude vers le plafond ou le sol
      for (const end of [seg.a, seg.b]) {
        const outward = end === seg.a ? -0.05 : 0.05
        const [px, pz] = alongX ? [end[0] + outward, end[2]] : [end[0], end[2] + outward]
        // Scellé seulement s'il entre vraiment dans un bloc (les murs
        // extérieurs en sont aussi). Pas de test « hors du rectangle » : au
        // seuil d'entrée, le mur extérieur est ouvert, le tuyau y pendait
        // coupé net dans le vide.
        if (insideWall(px, pz)) continue
        // Le bout libre : on recule le tuyau d'un rayon et il tourne
        const inset = end === seg.a ? radius : -radius
        if (alongX) end[0] += inset
        else end[2] += inset
        const turnY = high ? CEILING_Y : FLOOR_Y
        segments.push({ a: [end[0], y, end[2]], b: [end[0], turnY, end[2]], radius, color })
        joints.push({ at: [end[0], y, end[2]], radius: radius * 1.12, color })
        collars.push({ at: [end[0], high ? CEILING_Y - 0.04 : FLOOR_Y + 0.04, end[2]], axis: 'y', radius: radius * 1.35, length: 0.08, color: COLLAR_COLOR })
      }
    }
  }

  // --- 3. Passages accroupis ---------------------------------------------------
  const deadEnd = (c: number, r: number) => openings(maze, c, r) <= 1
  type Candidate = { c: number; r: number; direction: Direction }
  const candidates: Candidate[] = []
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      for (const direction of ['n', 'e'] as const) {
        const n = neighbour(c, r, direction)
        if (n.c >= MAZE_COLS || n.r >= MAZE_ROWS) continue
        if (!isOpen(maze, c, r, direction)) continue
        if (deadEnd(c, r) || deadEnd(n.c, n.r)) continue
        const entrance = (cc: number, rr: number) => cc === MAZE_ENTRANCE_COL && rr === 0
        if (entrance(c, r) || entrance(n.c, n.r)) continue
        candidates.push({ c, r, direction })
      }
    }
  }
  const crouch: CrouchPassage[] = []
  for (const cand of shuffled(candidates, random)) {
    if (crouch.length >= CROUCH_COUNT) break
    const close = crouch.some((p) => Math.abs(p.c - cand.c) + Math.abs(p.r - cand.r) < CROUCH_MIN_GAP + 1)
    if (close) continue
    const passage = buildCrouchPassage(cand, segments, collars, valves, pick)
    crouch.push(passage)
  }

  // --- 4. Fuites de vapeur -----------------------------------------------------
  // Tirage à part (le reste du labyrinthe ne change pas). Seulement aux
  // colliers visibles : du côté où le tuyau sort dans un couloir.
  const leakRandom = seededRandom((maze.seed ^ 0x51ed270b) >>> 0)
  const leaks: PipeLeak[] = []
  for (const cand of shuffled(leakCandidates, leakRandom)) {
    if (leaks.length >= LEAK_COUNT) break
    const along = cand.axis === 'x' ? 0 : 2
    const at: Vec3 = [...cand.at]
    at[along] += cand.side * 0.07
    if (insideWall(at[0], at[2]) || !insideMaze(at[0], at[2])) continue
    if (leaks.some((l) => Math.hypot(l.at[0] - at[0], l.at[2] - at[2]) < LEAK_MIN_GAP)) continue
    // Jet perpendiculaire au tuyau : vers le couloir pour un tuyau mural,
    // d'un côté ou de l'autre pour un tuyau de plafond, un peu vers le bas
    let [hx, hz] = cand.wallNormal ?? (cand.axis === 'x' ? [0, leakRandom() < 0.5 ? -1 : 1] : [leakRandom() < 0.5 ? -1 : 1, 0])
    // Et le long du tuyau, en s'écartant du mur d'où il sort : collée à ce
    // mur, la moitié de chaque bouffée y serait coupée net
    const away = cand.side * (0.5 + leakRandom() * 0.4)
    if (cand.axis === 'x') hx += away
    else hz += away
    // Près du sol (tuyau mural bas), jamais vers le bas
    const low = cand.at[1] < FLOOR_Y + 0.6
    const vy = cand.wallNormal ? (low ? leakRandom() * 0.4 : (leakRandom() - 0.4) * 0.8) : -0.2 - leakRandom() * 0.5
    const length = Math.hypot(hx, vy, hz)
    leaks.push({ at, dir: [hx / length, vy / length, hz / length] })
  }

  return { segments, joints, collars, valves, crouch, leaks }
}

// Faisceau de tuyaux en travers du passage, scellé dans les murs des deux
// côtés ; renvoie le passage avec l'emprise de l'obstacle en hauteur
function buildCrouchPassage(
  cand: { c: number; r: number; direction: Direction },
  segments: PipeSegment[],
  collars: PipeCollar[],
  valves: PipeValve[],
  pick: <T>(items: readonly T[]) => T,
): CrouchPassage {
  const { c, r, direction } = cand
  // Passage vers le Nord : il traverse la ligne r + 1, les tuyaux vont le
  // long de X ; vers l'Est : ligne c + 1, tuyaux le long de Z
  const alongX = direction === 'n'
  const line = alongX ? lineZ(r + 1) : lineX(c + 1)
  const gapFrom = (alongX ? lineX(c) : lineZ(r)) + HALF_WALL
  const gapTo = (alongX ? lineX(c + 1) : lineZ(r + 1)) - HALF_WALL
  const EMBED = 0.3
  const color = pick([0, 1, 4])
  // [décalage dans la profondeur, hauteur du bas du tuyau, rayon]
  const layout: [number, number, number][] = [
    [-0.24, CROUCH_CLEARANCE, 0.17],
    [0.22, CROUCH_CLEARANCE + 0.02, 0.15],
    [-0.2, CROUCH_CLEARANCE + 0.4, 0.13],
    [0.18, CROUCH_CLEARANCE + 0.36, 0.17],
    [0, CROUCH_CLEARANCE + 0.78, 0.12],
  ]
  layout.forEach(([depth, bottom, radius], i) => {
    const y = FLOOR_Y + bottom + radius
    const across = line + depth
    const a: Vec3 = alongX ? [gapFrom - EMBED, y, across] : [across, y, gapFrom - EMBED]
    const b: Vec3 = alongX ? [gapTo + EMBED, y, across] : [across, y, gapTo + EMBED]
    segments.push({ a, b, radius, color: i === 4 ? pick([2, 3]) : color })
  })
  // Une vanne sur le tuyau du bas, côté entrée : deux brides et un volant
  // au bout d'une courte tige, tourné vers celui qui arrive
  const mid = (gapFrom + gapTo) / 2 + 0.45
  const y0 = FLOOR_Y + CROUCH_CLEARANCE + 0.17
  const point = (t: number, depth: number): Vec3 => (alongX ? [t, y0, line + depth] : [line + depth, y0, t])
  const axis = alongX ? 'x' : 'z'
  collars.push({ at: point(mid - 0.12, -0.24), axis, radius: 0.24, length: 0.05, color: COLLAR_COLOR })
  collars.push({ at: point(mid + 0.12, -0.24), axis, radius: 0.24, length: 0.05, color: COLLAR_COLOR })
  valves.push({ at: point(mid, -0.24 - 0.33), stemFrom: point(mid, -0.24), facing: alongX ? 'z' : 'x', color: 4 })

  const half = CROUCH_DEPTH / 2
  const box: WallBox = alongX
    ? { minX: gapFrom, maxX: gapTo, minZ: line - half, maxZ: line + half }
    : { minX: line - half, maxX: line + half, minZ: gapFrom, maxZ: gapTo }
  return { c, r, direction, box }
}

function shuffled<T>(items: T[], random: () => number) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
