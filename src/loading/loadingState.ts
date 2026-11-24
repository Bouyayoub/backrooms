import { useSyncExternalStore } from 'react'

// Étapes successives du lancement du jeu :
//  - downloading : récupération des fichiers (réseau ou mémoire locale)
//  - preparing   : toute la carte est montée en 3D, derrière l'écran, le
//                  temps de compiler les shaders et d'envoyer les textures
//                  à la carte graphique (voir SceneWarmup)
//  - ready       : tout est prêt, on attend un clic/une touche du joueur
//  - entered     : l'écran de chargement disparaît, la partie commence
export type LoadingPhase = 'downloading' | 'preparing' | 'ready' | 'entered'

export type LoadingSnapshot = {
  phase: LoadingPhase
  loadedBytes: number
  totalBytes: number
  // Vrai si tous les fichiers venaient déjà de la mémoire locale (pas de
  // téléchargement réseau) — sert juste à adapter le texte affiché.
  fromCache: boolean
}

// L'objet est remplacé (jamais modifié sur place) à chaque changement :
// useSyncExternalStore compare les références pour détecter un changement.
let snapshot: LoadingSnapshot = {
  phase: 'downloading',
  loadedBytes: 0,
  totalBytes: 0,
  fromCache: true,
}
const listeners = new Set<() => void>()

function update(changes: Partial<LoadingSnapshot>) {
  snapshot = { ...snapshot, ...changes }
  listeners.forEach((listener) => listener())
}

export function setDownloadProgress(loadedBytes: number, totalBytes: number, fromCache: boolean) {
  update({ loadedBytes, totalBytes, fromCache })
}

export function setLoadingPhase(phase: LoadingPhase) {
  if (snapshot.phase === phase) return
  update({ phase })
}

export function subscribeLoading(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getLoadingSnapshot() {
  return snapshot
}

export function useLoadingState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => snapshot,
  )
}
