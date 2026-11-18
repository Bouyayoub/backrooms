import { broadcastEvent, getConnectionRole, getConnectionStatus, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import {
  B3_LAYOUTS,
  B3_PILLARS,
  B3_WALL_FACES,
  FIXED_MIRROR_RADIUS,
  MIRROR_STEPS,
  MIRROR_WIDTH,
  SENSOR_HOLD_TIME,
  SENSOR_RADIUS,
  type B3Layout,
} from './b3Config'
import { POOL_PILLAR_RADIUS } from '../scene/poolConfig'

// Salle B3 : orientation des miroirs, trajet du rayon, capteur.
//
// Comme le Lights Out (énigme 5a) : chaque tour (+45°) s'additionne, l'ordre
// ne compte pas ; les deux joueurs appliquent leurs tours et ceux de
// l'autre sans arbitrage. Seul le départ (disposition et orientations,
// tirées au lancement de la partie) vient de l'hôte, envoyé à l'arrivée de
// l'invité. La résolution est annoncée et fait foi. Une mort ne change
// rien ici : la salle reste telle quelle.

type Listener = () => void
const listeners = new Set<Listener>()
function notify() {
  listeners.forEach((listener) => listener())
}
export function subscribeB3(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const turnListeners = new Set<(index: number) => void>()
// Un miroir vient de tourner (son, bruit)
export function onB3Turn(listener: (index: number) => void) {
  turnListeners.add(listener)
  return () => {
    turnListeners.delete(listener)
  }
}

// Départ : une disposition au hasard ; chaque miroir de la chaîne mal
// orienté (1 à 7 pas de sa solution), les leurres au hasard
function randomStart(layout: B3Layout) {
  return layout.mirrors.map((mirror) => {
    const offset = 1 + Math.floor(Math.random() * (MIRROR_STEPS - 1))
    return mirror.solution === null ? Math.floor(Math.random() * MIRROR_STEPS) : (mirror.solution + offset) % MIRROR_STEPS
  })
}

const startLayout = Math.floor(Math.random() * B3_LAYOUTS.length)
const state = {
  layout: startLayout,
  orients: randomStart(B3_LAYOUTS[startLayout]),
  solved: false,
  litTime: 0,
}

if (import.meta.env.DEV) {
  const layout = B3_LAYOUTS[state.layout]
  console.log(`[debug] salle B3 : disposition ${state.layout + 1}/${B3_LAYOUTS.length}, solution ${layout.mirrors.filter((m) => m.solution !== null).map((m) => m.solution).join(', ')}`)
}

function isAuthority() {
  return getConnectionStatus() !== 'connected' || getConnectionRole() !== 'guest'
}

export function getB3Layout() {
  return B3_LAYOUTS[state.layout]
}
export function getMirrorOrient(index: number) {
  return state.orients[index]
}
export function isB3Solved() {
  return state.solved
}

// --- Tours
function applyTurn(index: number) {
  if (state.solved) return
  state.orients[index] = (state.orients[index] + 1) % MIRROR_STEPS
  turnListeners.forEach((listener) => listener(index))
  notify()
}
export function turnMirror(index: number) {
  if (state.solved) return
  applyTurn(index)
  broadcastEvent('b3-turn', { index })
}
onSharedEvent('b3-turn', (payload) => {
  const index = Number(payload.index)
  if (index >= 0 && index < state.orients.length) applyTurn(index)
})

// --- Départ et résolution partagés
onSharedEvent('b3-state', (payload) => {
  const layout = Number(payload.layout)
  if (layout >= 0 && layout < B3_LAYOUTS.length) state.layout = layout
  if (Array.isArray(payload.orients) && payload.orients.length === B3_LAYOUTS[state.layout].mirrors.length) {
    state.orients = payload.orients.map((value) => Number(value) % MIRROR_STEPS)
  }
  if (payload.solved) markSolved(false)
  notify()
})
onPeerJoined(() => {
  if (isAuthority()) broadcastEvent('b3-state', { layout: state.layout, orients: state.orients, solved: state.solved })
})

const solvedListeners = new Set<Listener>()
export function onB3Solved(listener: Listener) {
  solvedListeners.add(listener)
  return () => {
    solvedListeners.delete(listener)
  }
}
function markSolved(send: boolean) {
  if (state.solved) return
  state.solved = true
  solvedListeners.forEach((listener) => listener())
  if (send) broadcastEvent('b3-state', { layout: state.layout, orients: state.orients, solved: true })
  notify()
}

// --- Trajet du rayon (à plat) ---------------------------------------------------------
export type BeamPoint = { x: number; z: number }
export type BeamTrace = { points: BeamPoint[]; hitsSensor: boolean; mirrorsHit: number[] }

const MAX_BOUNCES = 12
const EPSILON = 1e-4

// Distance le long du rayon jusqu'au cercle (pilier), ou Infinity
function hitCircle(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, r: number) {
  const fx = ox - cx
  const fz = oz - cz
  const b = fx * dx + fz * dz
  const c = fx * fx + fz * fz - r * r
  const disc = b * b - c
  if (disc < 0) return Infinity
  const t = -b - Math.sqrt(disc)
  return t > EPSILON ? t : Infinity
}

// Distance le long du rayon jusqu'au segment du miroir (centre, normale), ou
// Infinity. `front` : touché sur sa face réfléchissante.
function hitMirror(ox: number, oz: number, dx: number, dz: number, cx: number, cz: number, nx: number, nz: number) {
  const denom = dx * nx + dz * nz
  if (Math.abs(denom) < EPSILON) {
    // Rayon parallèle à la glace : il la heurte par la tranche s'il passe
    // par son axe (pied, cadre) — bloqué
    const along = (cx - ox) * dx + (cz - oz) * dz
    const offset = Math.abs((cx - ox) * dz - (cz - oz) * dx)
    return { t: along > EPSILON && offset < 0.05 ? along : Infinity, front: false }
  }
  const t = ((cx - ox) * nx + (cz - oz) * nz) / denom
  if (t <= EPSILON) return { t: Infinity, front: false }
  const hx = ox + dx * t - cx
  const hz = oz + dz * t - cz
  // Le long de la glace (perpendiculaire à la normale)
  if (Math.abs(-hx * nz + hz * nx) > MIRROR_WIDTH / 2) return { t: Infinity, front: false }
  return { t, front: denom < 0 }
}

// Distance jusqu'aux murs de la salle (le rayon s'y arrête)
function hitWalls(ox: number, oz: number, dx: number, dz: number) {
  const F = B3_WALL_FACES
  let t = Infinity
  if (dx > EPSILON) t = Math.min(t, (F.east - ox) / dx)
  if (dx < -EPSILON) t = Math.min(t, (F.west - ox) / dx)
  if (dz > EPSILON) t = Math.min(t, (F.north - oz) / dz)
  if (dz < -EPSILON) t = Math.min(t, (F.south - oz) / dz)
  return t
}

export function normalOf(orient: number) {
  const angle = (orient * Math.PI * 2) / MIRROR_STEPS
  return { x: Math.cos(angle), z: Math.sin(angle) }
}

export function traceBeam(layout: B3Layout = getB3Layout(), orients: number[] = state.orients): BeamTrace {
  const { source, mirrors, sensor } = layout
  let ox = source.x
  let oz = source.z
  let dx = source.dir.x
  let dz = source.dir.z
  const points: BeamPoint[] = [{ x: ox, z: oz }]
  const mirrorsHit: number[] = []
  for (let bounce = 0; bounce < MAX_BOUNCES; bounce++) {
    let best = hitWalls(ox, oz, dx, dz)
    let mirror = -1
    let front = false
    for (const pillar of B3_PILLARS) best = Math.min(best, hitCircle(ox, oz, dx, dz, pillar.x, pillar.z, POOL_PILLAR_RADIUS))
    // Le pied du miroir fixe (le rayon en part : seul un retour l'arrête)
    if (bounce > 0) best = Math.min(best, hitCircle(ox, oz, dx, dz, source.x, source.z, FIXED_MIRROR_RADIUS))
    for (const def of mirrors) {
      const n = normalOf(orients[def.index])
      const hit = hitMirror(ox, oz, dx, dz, def.x, def.z, n.x, n.z)
      if (hit.t < best) {
        best = hit.t
        mirror = def.index
        front = hit.front
      }
    }
    ox += dx * best
    oz += dz * best
    points.push({ x: ox, z: oz })
    if (mirror < 0 || !front) {
      // Mur, pilier ou dos d'un miroir : fin. Capteur : sur son mur, à sa
      // hauteur
      const hitsSensor = mirror < 0 && Math.hypot(ox - sensor.x, oz - sensor.z) < SENSOR_RADIUS
      return { points, hitsSensor, mirrorsHit }
    }
    mirrorsHit.push(mirror)
    const n = normalOf(orients[mirror])
    const dot = dx * n.x + dz * n.z
    dx -= 2 * dot * n.x
    dz -= 2 * dot * n.z
    // Les pas de 45° gardent le rayon parallèle aux murs : on arrondit
    dx = Math.round(dx)
    dz = Math.round(dz)
  }
  return { points, hitsSensor: false, mirrorsHit }
}

// Une fois par image : le capteur éclairé assez longtemps → résolu
// (l'hôte, ou le joueur seul, en décide et l'annonce)
export function stepB3(delta: number, trace: BeamTrace) {
  if (state.solved) return
  state.litTime = trace.hitsSensor ? state.litTime + delta : 0
  if (state.litTime >= SENSOR_HOLD_TIME && isAuthority()) markSolved(true)
}

// Debug et tests : changer de disposition (départ mélangé)
export function debugSetLayout(index: number) {
  state.layout = ((index % B3_LAYOUTS.length) + B3_LAYOUTS.length) % B3_LAYOUTS.length
  state.orients = randomStart(B3_LAYOUTS[state.layout])
  state.solved = false
  state.litTime = 0
  broadcastEvent('b3-state', { layout: state.layout, orients: state.orients, solved: false })
  notify()
}

// --- Debug : toute la chaîne orientée sauf le dernier miroir (un tour à
// faire), sans grincement (l'Entité n'entend rien)
export function debugAlmostSolve() {
  if (state.solved) return
  getB3Layout().mirrors.forEach((mirror) => {
    if (mirror.solution === null) return
    state.orients[mirror.index] = mirror.index === 3 ? (mirror.solution + MIRROR_STEPS - 1) % MIRROR_STEPS : mirror.solution
  })
  broadcastEvent('b3-state', { layout: state.layout, orients: state.orients, solved: false })
  notify()
}
