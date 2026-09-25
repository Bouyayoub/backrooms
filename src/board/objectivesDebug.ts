import { recordFound, resetProgress } from './objectiveProgress'

// TEMPORAIRE, uniquement en développement : permet de simuler la
// progression depuis la console du navigateur (F12). Utile surtout pour les
// objectifs à plusieurs exemplaires (« 1/3 »), tant que le décor n'en
// contient pas assez pour les tester en jouant.
//
//   objectives.found('stop-sign')  → valide un exemplaire fictif de plus
//   objectives.reset()             → remet tout à zéro
if (import.meta.env.DEV) {
  let counter = 0
  const helper = {
    found(objectiveId: string) {
      recordFound(objectiveId, `debug-${counter++}`, null)
    },
    reset: resetProgress,
  }
  ;(window as unknown as { objectives: typeof helper }).objectives = helper
}
