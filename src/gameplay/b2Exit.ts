// Sortie de la salle B2 (grille levée une fois le fusible branché, voir
// b2State). À part, sans dépendances : zoneConfig s'en sert pour débloquer
// la salle suivante.
let exitOpen = false

export function isB2ExitOpen() {
  return exitOpen
}

export function setB2ExitOpen(open: boolean) {
  exitOpen = open
}
