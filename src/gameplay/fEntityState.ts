import { F_DUCT, F_ENTITY_KILL_RADIUS, isHeardByFEntity } from './fConfig'
import { createEntity66 } from './entity66State'

// ENTITÉ 66 de la salle F (voir entity66State) : mortelle, comme en B2 et
// B3. Elle entend les quais et l'îlot (pas l'eau, domaine de l'Ombre) : le
// moteur de la pompe, le levier de l'hélice. Rayon de mise à mort élargi
// pour atteindre le levier, au milieu de la salle.
export const fEntity = createEntity66({
  id: 'f',
  duct: F_DUCT,
  isInRoom: isHeardByFEntity,
  lethal: true,
  tuning: { KILL_RADIUS: F_ENTITY_KILL_RADIUS },
})
