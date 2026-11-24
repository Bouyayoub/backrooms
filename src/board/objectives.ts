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
  { id: 'graffiti-tag', floor: 0, name: 'Tag', required: 1 },
  { id: 'teddy-bear', floor: 0, name: 'Ours en peluche', required: 1 },
]

export function objectivesOf(floor: Floor) {
  return OBJECTIVES.filter((objective) => objective.floor === floor)
}
