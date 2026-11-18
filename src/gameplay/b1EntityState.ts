import { B1_DUCT, isInB1 } from './b1Config'
import { createEntity66 } from './entity66State'
import { registerRoomDebug } from '../debug/debugKeys'

// ENTITÉ 66 de la salle B1 (voir entity66State) : le tutoriel du bruit, rien
// n'y est mortel. Chaque joueur fait tourner la sienne.
export const b1Entity = createEntity66({ id: 'b1', duct: B1_DUCT, isInRoom: isInB1 })

// Debug : l'Entité vient secouer la grille regardée et surgir
registerRoomDebug(['minus1-b1'], 'A', 'Salle B1 : l’Entité 66 vient surgir à la grille regardée', () => {
  b1Entity.debugPeekRequested = true
})
