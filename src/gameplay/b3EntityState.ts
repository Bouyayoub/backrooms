import { B3_DUCT, isInB3 } from './b3Config'
import { createEntity66 } from './entity66State'

// ENTITÉ 66 de la salle B3 (voir entity66State) : mortelle, comme en B2.
// Chaque miroir tourné grince : c'est ce qu'elle entend.
export const b3Entity = createEntity66({ id: 'b3', duct: B3_DUCT, isInRoom: isInB3, lethal: true })
