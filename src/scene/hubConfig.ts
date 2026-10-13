import type { BoxCollider } from './colliders'
import { getZoneBounds } from './zoneConfig'

export const PILLAR_SIZE = 0.8

// 2 colonnes × 3 rangées, de part et d'autre de l'axe de la porte du sas :
// on entre dans le hub par une allée centrale dégagée, mais les piliers
// coupent la vue vers les côtés (et vers la sortie de droite).
const HUB = getZoneBounds('hub')
const PILLAR_COLUMNS_X = [-4, 4]
const PILLAR_ROWS_Z = [HUB.maxZ - 4, HUB.maxZ - 8, HUB.maxZ - 12]

export const HUB_PILLARS: BoxCollider[] = PILLAR_ROWS_Z.flatMap((z) =>
  PILLAR_COLUMNS_X.map((x) => ({
    minX: x - PILLAR_SIZE / 2,
    maxX: x + PILLAR_SIZE / 2,
    minZ: z - PILLAR_SIZE / 2,
    maxZ: z + PILLAR_SIZE / 2,
  })),
)
