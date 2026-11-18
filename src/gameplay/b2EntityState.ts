import { B2_DUCT, isInB2 } from './b2Config'
import { createEntity66 } from './entity66State'

// ENTITÉ 66 de la salle B2 (voir entity66State) : cette fois, elle peut
// tuer. Partagée : l'hôte décide de tout, l'invité suit.
export const b2Entity = createEntity66({ id: 'b2', duct: B2_DUCT, isInRoom: isInB2, lethal: true })
