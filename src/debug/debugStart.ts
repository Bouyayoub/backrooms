import { SPAWN_POINT } from '../scene/dimensions'
import { getZoneBounds, type ZoneId } from '../scene/zoneConfig'

// TEMPORAIRE, dev uniquement : démarrer directement devant une énigme pour
// enchaîner les tests, via un paramètre dans l'adresse :
//
//   http://localhost:5173/?start=neons   → salle B, face au couloir des néons
//
// Sans paramètre (ou en production), départ normal au spawn. Les
// réapparitions après une mort se font au même point de départ.
// Pour une future énigme : ajouter une entrée à DEBUG_STARTS.

type StartPoint = {
  x: number
  z: number
  // Regard initial (même convention que le joueur : l'avant est
  // (-sin(yaw), -cos(yaw)), yaw = 0 regarde vers -Z)
  yaw: number
  // Zones à débloquer d'office (le chemin normal pour y arriver est sauté)
  zones: ZoneId[]
}

const ventExitRoom = getZoneBounds('vent-exit-room')

const DEBUG_STARTS: Record<string, StartPoint> = {
  neons: {
    x: ventExitRoom.minX + 3,
    z: (ventExitRoom.minZ + ventExitRoom.maxZ) / 2,
    yaw: Math.PI / 2, // vers -X, l'entrée du couloir
    zones: ['vent-exit-room', 'neon-corridor', 'neon-end-room'],
  },
}

const requested = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('start') : null
const debugStart = requested ? DEBUG_STARTS[requested] : undefined
if (requested) {
  console.log(
    debugStart
      ? `[debug] départ "${requested}"`
      : `[debug] départ "${requested}" inconnu, choix : ${Object.keys(DEBUG_STARTS).join(', ')}`,
  )
}

export const START_POINT: StartPoint = debugStart ?? {
  x: SPAWN_POINT.x,
  z: SPAWN_POINT.z,
  yaw: 0,
  zones: [],
}
