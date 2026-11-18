import { broadcastEvent, getConnectionRole, getConnectionStatus, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'
import { subscribeDeath, isPlayerDead } from '../death/deathState'
import {
  B2_EDGES,
  DEAD_END_PULL,
  FLOAT_RETURN_TIME,
  FLOW_ACCEL,
  FLOW_DECEL,
  FLOW_SPEED,
  SLUICE_SPEED,
  SLUICE_SWITCH,
  VALVE_PULSE,
  edgeLength,
  type CanalEdgeId,
} from './b2Config'
import { setB2ExitOpen } from './b2Exit'

// Salle B2 : vannes, portes-écluses, flotteur, fusible.
//
// L'hôte (ou le joueur seul) fait avancer le flotteur et envoie son état
// régulièrement ; l'invité calcule pareil de son côté (mêmes vannes, mêmes
// leviers, connus par les événements) et se recale sur l'hôte. Vannes,
// leviers et fusible passent par des événements partagés.

const REMOTE_TIMEOUT_MS = 2000
const SEND_INTERVAL = 0.25

export type FuseState = 'float' | 'carried-host' | 'carried-guest' | 'placed'
export type FloatEvent = 'sucked' | 'returned' | 'docked'

type Listener = () => void

const state = {
  edge: 'p1' as CanalEdgeId,
  s: 0,
  speed: 0,
  // > 0 : aspiré, il ressort à la source dans ce temps
  gone: 0,
  docked: false,
  // Temps restant de la poussée de chaque vanne
  pulses: [0, 0, 0],
  // Leviers tenus (soi, l'autre, le fantôme de debug)
  localGates: [false, false],
  remoteGates: [false, false],
  // Angle actuel de chaque porte (0 = repos, 1 = levier tenu)
  gateTurn: [0, 0],
  fuse: 'float' as FuseState,
  sendTimer: 0,
}
// Debug : un fantôme joue l'autre côté (voir PoolRoomB2)
const ghost = { gates: false, valves: false, valveWait: 0 }

const listeners = new Set<Listener>()
const floatListeners = new Set<(event: FloatEvent) => void>()
const valveListeners = new Set<(index: number, local: boolean) => void>()

function notify() {
  listeners.forEach((listener) => listener())
}
export function subscribeB2(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
// Aspiré, revenu à la source, arrivé : sons et éclaboussures
export function onB2Float(listener: (event: FloatEvent) => void) {
  floatListeners.add(listener)
  return () => {
    floatListeners.delete(listener)
  }
}
// Une vanne vient d'être tournée (coup de bélier) ; `local` : par soi
export function onB2Valve(listener: (index: number, local: boolean) => void) {
  valveListeners.add(listener)
  return () => {
    valveListeners.delete(listener)
  }
}

function isRemoteConnected() {
  return getRemoteState() !== null && getRemoteStateAge() < REMOTE_TIMEOUT_MS
}
function isAuthority() {
  return getConnectionStatus() !== 'connected' || getConnectionRole() !== 'guest'
}
function myCarry(): FuseState {
  return isAuthority() ? 'carried-host' : 'carried-guest'
}

// --- Lecture
export function getB2Float() {
  return state
}
export function isGateHeld(index: number) {
  return state.localGates[index] || (state.remoteGates[index] && isRemoteConnected()) || isGhostGateHeld(index)
}
// 0 = repos, 1 = levier tenu (pour le dessin)
export function getGateTurn(index: number) {
  return state.gateTurn[index]
}
export function isValvePushing(index: number) {
  return state.pulses[index] > 0
}
export function getFuseState() {
  return state.fuse
}
export function isCarryingFuse() {
  return state.fuse === myCarry()
}
export function isB2Solved() {
  return state.fuse === 'placed'
}
// Position du flotteur (et direction du tronçon)
export function floatPosition(out: { x: number; z: number; dirX: number; dirZ: number }) {
  const edge = B2_EDGES[state.edge]
  const length = edgeLength(edge)
  const k = Math.min(1, state.s / length)
  out.x = edge.from.x + (edge.to.x - edge.from.x) * k
  out.z = edge.from.z + (edge.to.z - edge.from.z) * k
  out.dirX = (edge.to.x - edge.from.x) / length
  out.dirZ = (edge.to.z - edge.from.z) / length
  return out
}

// --- Vannes
function applyValve(index: number, local: boolean) {
  state.pulses[index] = VALVE_PULSE
  valveListeners.forEach((listener) => listener(index, local))
}
export function turnValve(index: number) {
  applyValve(index, true)
  broadcastEvent('b2-valve', { index })
}
onSharedEvent('b2-valve', (payload) => {
  const index = Number(payload.index)
  if (index >= 0 && index < 3) applyValve(index, false)
})

// --- Leviers
export function setLocalGate(index: number, held: boolean) {
  if (state.localGates[index] === held) return
  state.localGates[index] = held
  broadcastEvent('b2-gate', { index, held })
  notify()
}
onSharedEvent('b2-gate', (payload) => {
  const index = Number(payload.index)
  if (index === 0 || index === 1) state.remoteGates[index] = Boolean(payload.held)
  notify()
})

// --- Fusible
function setFuse(next: FuseState, send: boolean) {
  if (state.fuse === next || state.fuse === 'placed') return
  state.fuse = next
  setB2ExitOpen(next === 'placed')
  if (send) broadcastEvent('b2-fuse', { fuse: next })
  notify()
}
export function takeFuse() {
  if (state.fuse === 'float' && state.docked) setFuse(myCarry(), true)
}
export function placeFuse() {
  if (isCarryingFuse()) setFuse('placed', true)
}
onSharedEvent('b2-fuse', (payload) => {
  const fuse = payload.fuse as FuseState
  if (fuse === 'float' || fuse === 'carried-host' || fuse === 'carried-guest' || fuse === 'placed') setFuse(fuse, false)
})

// Mort : on lâche les leviers, et le fusible porté retourne dans le
// flotteur (l'état de la salle est conservé)
subscribeDeath(() => {
  if (!isPlayerDead()) return
  setLocalGate(0, false)
  setLocalGate(1, false)
  if (isCarryingFuse()) setFuse('float', true)
})

// --- Flotteur (état envoyé par l'hôte)
function sendFloat() {
  if (!isAuthority() || getConnectionStatus() !== 'connected') return
  broadcastEvent('b2-float', { edge: state.edge, s: state.s, speed: state.speed, gone: state.gone, docked: state.docked })
}
onSharedEvent('b2-float', (payload) => {
  if (isAuthority()) return
  const edge = payload.edge as CanalEdgeId
  if (!(edge in B2_EDGES)) return
  const wasDocked = state.docked
  if (edge !== state.edge || Math.abs(Number(payload.s) - state.s) > 0.6) {
    state.edge = edge
    state.s = Number(payload.s) || 0
  } else {
    state.s += (Number(payload.s) - state.s) * 0.5
  }
  state.speed = Number(payload.speed) || 0
  const gone = Number(payload.gone) || 0
  if (gone > 0 && state.gone <= 0) floatListeners.forEach((listener) => listener('sucked'))
  state.gone = gone
  state.docked = Boolean(payload.docked)
  if (state.docked && !wasDocked) {
    floatListeners.forEach((listener) => listener('docked'))
    notify()
  }
})

onPeerJoined(() => {
  if (!isAuthority()) return
  sendFloat()
  if (state.fuse !== 'float') broadcastEvent('b2-fuse', { fuse: state.fuse })
  state.localGates.forEach((held, index) => held && broadcastEvent('b2-gate', { index, held }))
})

function emitFloat(event: FloatEvent) {
  floatListeners.forEach((listener) => listener(event))
}

// Tronçon suivant au bout de `edge` (selon les portes), ou null
function nextEdge(edge: CanalEdgeId): CanalEdgeId | null {
  if (edge === 'p1') return state.gateTurn[0] >= SLUICE_SWITCH ? 'p2' : 'd1'
  if (edge === 'p2') return state.gateTurn[1] >= SLUICE_SWITCH ? 'p3' : 'd2'
  return null
}

// Une fois par image (B2Logic). `ghostValve` : le fantôme A tourne une vanne
// (renvoie false s'il préfère attendre)
export function stepB2(rawDelta: number, ghostValve: (index: number) => boolean) {
  const delta = Math.min(rawDelta, 0.1)
  for (let i = 0; i < 3; i++) state.pulses[i] = Math.max(0, state.pulses[i] - delta)
  for (let i = 0; i < 2; i++) {
    const target = isGateHeld(i) ? 1 : 0
    const step = (SLUICE_SPEED / (Math.PI / 2)) * delta
    state.gateTurn[i] += Math.max(-step, Math.min(step, target - state.gateTurn[i]))
  }

  stepGhost(delta, ghostValve)

  // Aspiré : il ressort à la source
  if (state.gone > 0) {
    state.gone -= delta
    if (state.gone <= 0) {
      state.gone = 0
      state.edge = 'p1'
      state.s = 0
      state.speed = 0
      emitFloat('returned')
      sendFloat()
    }
    return
  }
  if (state.docked) return

  const edge = B2_EDGES[state.edge]
  const pushed = state.pulses[edge.valve] > 0
  const target = pushed ? FLOW_SPEED : edge.deadEnd ? DEAD_END_PULL : 0
  const rate = target > state.speed ? FLOW_ACCEL : FLOW_DECEL
  state.speed += Math.max(-rate * delta, Math.min(rate * delta, target - state.speed))
  state.s += state.speed * delta

  const length = edgeLength(edge)
  if (state.s >= length) {
    // Les décisions (aiguillage, aspiration, arrivée) : l'hôte seulement ;
    // l'invité attend son état
    if (!isAuthority()) {
      state.s = length
    } else if (edge.deadEnd) {
      state.gone = FLOAT_RETURN_TIME
      state.s = length
      emitFloat('sucked')
      sendFloat()
    } else if (state.edge === 'p3') {
      state.s = length
      state.docked = true
      state.speed = 0
      emitFloat('docked')
      sendFloat()
      notify()
    } else {
      const next = nextEdge(state.edge)
      if (next) {
        state.s -= length
        state.edge = next
        sendFloat()
      }
    }
  }

  if (isAuthority() && state.speed > 0.01) {
    state.sendTimer += delta
    if (state.sendTimer >= SEND_INTERVAL) {
      state.sendTimer = 0
      sendFloat()
    }
  }
}

// --- Debug -------------------------------------------------------------------------------
// Fantôme B (on joue A) : il tient la bonne porte quand le flotteur arrive
// à un embranchement. Fantôme A (on joue B) : il tourne la vanne de la
// portion où le flotteur s'est arrêté.
const GHOST_GATE_REACH = 2.5
const GHOST_VALVE_DELAY = 1.5

function isGhostGateHeld(index: number) {
  if (!ghost.gates) return false
  const approach: CanalEdgeId = index === 0 ? 'p1' : 'p2'
  const after: CanalEdgeId = index === 0 ? 'p2' : 'p3'
  if (state.edge === after && state.s < 1) return true
  return state.edge === approach && edgeLength(B2_EDGES[approach]) - state.s < GHOST_GATE_REACH
}

function stepGhost(delta: number, ghostValve: (index: number) => boolean) {
  if (!ghost.valves || state.docked || state.gone > 0) return
  const edge = B2_EDGES[state.edge]
  if (edge.deadEnd || state.pulses[edge.valve] > 0 || state.speed > 0.05) {
    ghost.valveWait = GHOST_VALVE_DELAY
    return
  }
  ghost.valveWait -= delta
  if (ghost.valveWait <= 0 && ghostValve(edge.valve)) ghost.valveWait = GHOST_VALVE_DELAY
}

export function toggleGhostGates() {
  ghost.gates = !ghost.gates
  return ghost.gates
}
export function toggleGhostValves() {
  ghost.valves = !ghost.valves
  ghost.valveWait = 0.5
  return ghost.valves
}
