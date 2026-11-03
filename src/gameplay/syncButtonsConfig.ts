import { getZoneBounds, HUB_EAST_EXIT_Z } from '../scene/zoneConfig'
import type { SyncButtonId } from './syncButtonsState'

const ROOM = getZoneBounds('sync-buttons-room')

// Porte de sortie au milieu du mur est de la salle, alignée sur l'entrée
// depuis le hub. Mêmes dimensions que la porte du sas.
export const SYNC_DOOR_X = ROOM.maxX
export const SYNC_DOOR_Z = HUB_EAST_EXIT_Z
export const SYNC_DOOR_WIDTH = 1.2
export const SYNC_DOOR_HEIGHT = 2.2

// Deux pupitres côté entrée, aux deux extrémités gauche et droite de la salle :
// ~11 m entre eux. Le joueur se place côté ouest et regarde vers l'est,
// donc il a la porte et son panneau témoin dans le champ de vision pendant
// qu'il maintient le bouton.
const PEDESTAL_OFFSET_Z = 5.5
export const SYNC_PEDESTALS: { id: SyncButtonId; x: number; z: number }[] = [
  { id: 'left', x: ROOM.minX + 3, z: SYNC_DOOR_Z - PEDESTAL_OFFSET_Z },
  { id: 'right', x: ROOM.minX + 3, z: SYNC_DOOR_Z + PEDESTAL_OFFSET_Z },
]
export const PEDESTAL_SIZE = 0.5
export const PEDESTAL_HEIGHT = 1
export const PEDESTAL_INTERACT_DISTANCE = 1.4
// Armoire électrique ("Utility Box 01", Poly Haven, voir CREDITS.md)
export const PEDESTAL_MODEL_PATH = '/models/props/pedestal.glb'
