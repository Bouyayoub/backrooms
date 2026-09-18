export type LookState = { yaw: number; pitch: number }

// Empêche de retourner complètement la tête (comme dans un FPS classique)
const PITCH_LIMIT = Math.PI / 2 - 0.05

const look: LookState = { yaw: 0, pitch: 0 }

export function applyLookDelta(deltaYaw: number, deltaPitch: number) {
  look.yaw -= deltaYaw
  look.pitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, look.pitch - deltaPitch))
}

export function getLookState(): LookState {
  return look
}
