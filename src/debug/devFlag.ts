// MODE DEV — TEMPORAIRE, pour tester les étages -1 et -2 sur téléphone ; à
// retirer ensuite (avec devWorld.ts, DevBadge et le bouton des Options).
//
// Activé depuis Options (l'application installée n'a pas de barre
// d'adresse) ou avec ?dev dans l'adresse. Il est mémorisé sur l'appareil.
// Les DEUX joueurs doivent l'activer : chacun démarre alors devant
// l'ascenseur du hub, et toute partie commencée ou rejointe a ses énigmes
// déjà réussies (voir devWorld.ts). Rien n'est sauvegardé.
//
// Fichier sans dépendances : debugStart et la sauvegarde le lisent tôt.

const KEY = 'backrooms-dev'

function readStored() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export const DEV_MODE = readStored() || new URLSearchParams(window.location.search).has('dev')

// Code demandé pour l'activer depuis les Options (le désactiver n'en
// demande pas). Une simple barrière pour la démo : il est lisible dans le
// code du jeu, ce n'est pas une protection
const DEV_CODE = 'dev2000'
export function isDevCode(code: string) {
  return code.trim().toLowerCase() === DEV_CODE
}

// Le départ se décide au chargement du jeu : on recharge la page
export function setDevMode(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Stockage refusé : seul ?dev marchera
  }
  window.location.reload()
}
