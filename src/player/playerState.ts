import { Vector3 } from 'three'

// Position du joueur, mise à jour par PlayerController à chaque frame, lue
// par tout système qui a besoin de savoir où il se trouve (plaques de
// pression, futurs déclencheurs, IA du monstre...).
export const playerPosition = new Vector3()
