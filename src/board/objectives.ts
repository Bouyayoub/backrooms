// Les objets à trouver et photographier dans les backrooms. Pour en ajouter
// un, il suffit d'ajouter une ligne : la vue du tableau s'adapte toute seule.
export type ObjectiveDefinition = {
  id: string
  name: string
  required: number // combien d'exemplaires il faut photographier
}

export const OBJECTIVES: ObjectiveDefinition[] = [
  { id: 'stop-sign', name: 'Panneau stop', required: 3 },
  { id: 'upside-down-chair', name: "Chaise à l'envers", required: 1 },
  { id: 'graffiti-tag', name: 'Tag', required: 1 },
  { id: 'teddy-bear', name: 'Ours en peluche', required: 1 },
]
