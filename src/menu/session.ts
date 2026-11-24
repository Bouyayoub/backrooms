import { canSave, saveGame } from '../save/saveGame'

// CHANGER DE PARTIE : on recharge la page. C'est la façon la plus sûre de
// repartir d'un monde neuf (toutes les énigmes, les portes, les créatures),
// et c'est rapide : les fichiers du jeu sont déjà dans la mémoire du
// navigateur.

const JOIN_KEY = 'backrooms-join'

// Retour au menu principal, partie sauvegardée
export async function leaveToMenu() {
  if (canSave()) await saveGame()
  window.location.reload()
}

// Part rejoindre la partie d'un autre joueur
export async function leaveToJoin(code: string) {
  if (canSave()) await saveGame()
  sessionStorage.setItem(JOIN_KEY, code)
  window.location.reload()
}

// Code laissé avant de recharger : lu une seule fois, au lancement
const pendingJoin = sessionStorage.getItem(JOIN_KEY)
sessionStorage.removeItem(JOIN_KEY)
export function getPendingJoin() {
  return pendingJoin
}
