import { START_POINT } from '../debug/debugStart'

export type LookState = { yaw: number; pitch: number }

// Empêche de retourner complètement la tête (comme dans un FPS classique)
const PITCH_LIMIT = Math.PI / 2 - 0.05

const look: LookState = { yaw: START_POINT.yaw, pitch: 0 }

export function applyLookDelta(deltaYaw: number, deltaPitch: number) {
  look.yaw -= deltaYaw
  look.pitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, look.pitch - deltaPitch))
}

// Regard imposé par le jeu (jumpscare, réapparition)
export function setLook(yaw: number, pitch: number) {
  look.yaw = yaw
  look.pitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, pitch))
}

export function getLookState(): LookState {
  return look
}
