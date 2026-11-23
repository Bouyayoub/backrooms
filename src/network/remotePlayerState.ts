import type { AnimationName } from '../player/characterModelShared'

// Ce qu'on reçoit de l'autre joueur, à chaque message "state" (voir
// connection.ts). y est la hauteur des yeux (pas des pieds) et eyeHeight
// permet à RemotePlayer de calculer où poser les pieds au sol, exactement
// comme CharacterModel le fait pour soi-même localement.
export type RemoteState = {
  x: number
  y: number
  z: number
  yaw: number
  eyeHeight: number
  animation: AnimationName
  // Caché (dans un tuyau de la salle A3)
  hidden?: boolean
  // Lampe torche (niveau -2) : en main, et direction du faisceau quand elle
  // est allumée (regard : yaw/pitch, force du faisceau de 0 à 1)
  torch?: boolean
  beam?: { yaw: number; pitch: number; power: number }
}

let state: RemoteState | null = null
let lastUpdate = 0

export function setRemoteState(next: RemoteState) {
  state = next
  lastUpdate = performance.now()
}

export function getRemoteState() {
  return state
}

// Temps écoulé (ms) depuis la dernière donnée reçue — sert à détecter un
// joueur distant qui ne répond plus (Infinity si on n'a jamais rien reçu).
export function getRemoteStateAge() {
  return state ? performance.now() - lastUpdate : Infinity
}

export function clearRemoteState() {
  state = null
}
