// Les objets à trouver et photographier dans les backrooms, étage par étage
// (chaque étage a son tableau, sa liste et son dépôt). Pour en ajouter un, il
// suffit d'ajouter une ligne : la vue du tableau s'adapte toute seule.
export type Floor = 0 | -1 | -2

export const FLOORS: Floor[] = [0, -1, -2]

export const FLOOR_NAMES: Record<Floor, string> = {
  0: 'Niveau 0',
  [-1]: 'Niveau -1 — Poolrooms',
  [-2]: 'Niveau -2 — Conduits',
}

export type ObjectiveDefinition = {
  id: string
  floor: Floor
  name: string
  required: number // combien d'exemplaires il faut photographier (1 ou 2)
}

export const OBJECTIVES: ObjectiveDefinition[] = [
  { id: 'stop-sign', floor: 0, name: 'Panneau stop', required: 2 },
  { id: 'upside-down-chair', floor: 0, name: "Chaise à l'envers", required: 1 },
  { id: 'graffiti-tag', floor: 0, name: 'Tag « NO EXIT »', required: 1 },
  { id: 'teddy-bear', floor: 0, name: 'Ours en peluche', required: 1 },
  { id: 'wheelchair', floor: 0, name: 'Fauteuil roulant', required: 1 },
  { id: 'television', floor: 0, name: 'Vieux téléviseur en bois', required: 1 },
  { id: 'grandfather-clock', floor: 0, name: 'Horloge comtoise', required: 1 },
  { id: 'suitcase', floor: 0, name: 'Valise ancienne', required: 1 },
  { id: 'boombox', floor: 0, name: 'Radiocassette', required: 1 },
  { id: 'ukulele', floor: 0, name: 'Ukulélé', required: 1 },

  { id: 'rubber-duck', floor: -1, name: 'Canard en plastique', required: 2 },
  { id: 'lifebuoy', floor: -1, name: 'Bouée de sauvetage', required: 1 },
  { id: 'life-jacket', floor: -1, name: 'Gilet de sauvetage', required: 1 },
  { id: 'bronze-shark', floor: -1, name: 'Requin en bronze', required: 1 },
  { id: 'garden-gnome', floor: -1, name: 'Nain de jardin', required: 1 },
  { id: 'rubber-boots', floor: -1, name: 'Bottes en caoutchouc', required: 1 },
  { id: 'plastic-chair', floor: -1, name: 'Chaise en plastique blanche', required: 1 },
  { id: 'ship-model', floor: -1, name: 'Maquette de bateau', required: 1 },
  { id: 'old-tyre', floor: -1, name: 'Vieux pneu', required: 1 },
  { id: 'watering-can', floor: -1, name: 'Arrosoir', required: 1 },

  { id: 'gas-mask', floor: -2, name: 'Masque à gaz', required: 1 },
  { id: 'video-camera', floor: -2, name: 'Vieille caméra', required: 1 },
  { id: 'bull-head', floor: -2, name: 'Tête de taureau', required: 1 },
  { id: 'microscope', floor: -2, name: 'Microscope gris', required: 1 },
  { id: 'red-jerrycan', floor: -2, name: 'Jerrican rouge', required: 1 },
  { id: 'toolbox', floor: -2, name: 'Boîte à outils', required: 1 },
  { id: 'oil-lamp', floor: -2, name: 'Lampe à pétrole', required: 1 },
  { id: 'metal-detector', floor: -2, name: 'Détecteur de métaux', required: 1 },
]

export function objectivesOf(floor: Floor) {
  return OBJECTIVES.filter((objective) => objective.floor === floor)
}
