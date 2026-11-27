import { DEV_MODE } from './devFlag'
import { dispatchSharedEvent, restoreWorld } from '../network/sharedEvents'
import { setSoundMuted } from '../audio/masterVolume'
import { debugSolveCircuit } from '../gameplay/circuitState'
import { getMirrorRound } from '../gameplay/mirrorState'
import { debugSolveF } from '../gameplay/fState'
import { applyEndingTest } from './endingTest'

// MODE DEV (TEMPORAIRE, voir devFlag.ts) : toutes les énigmes à deux sont
// réussies en entrant dans la partie.
//
// Même principe que la reprise d'une sauvegarde : on rejoue les événements
// « réussi » que chaque énigme comprend déjà. Chez l'hôte, ils sont ensuite
// renvoyés à l'invité qui rejoint, comme pour une vraie partie.
//
// Pas concernés (rien à garder entre deux passages) : le sas de l'énigme 1
// et le couloir des néons (énigme 8), inutiles en partant de l'ascenseur.
const SOLVED_EVENTS: [string, Record<string, unknown>][] = [
  // Étage 0
  ['sync-passage-open', {}], // énigme 2
  ['vent-door-open', {}], // énigme 3
  ['lights-out-solved', {}], // énigme 5a
  ['elevator-unlocked', {}], // énigme 10
  // Étage -1 (A2 démarre déjà au niveau d'eau du quai)
  ['a2-grate-open', {}],
  ['a3-solved', {}],
  ['b2-fuse', { fuse: 'placed' }], // lève aussi la grille vers B3
  ['b3-state', { solved: true }],
]

// Durée pendant laquelle les sons de réussite (porte, ding...) sont coupés
const MUTE_MS = 1500

export function applyDevWorld() {
  if (!DEV_MODE) return
  setSoundMuted(true)
  window.setTimeout(() => setSoundMuted(false), MUTE_MS)
  restoreWorld(SOLVED_EVENTS)
  debugSolveCircuit() // énigme 5b : tuiles tournées dans le bon sens
  // Énigme 7 : la bonne réponse de la distribution en cours
  const round = getMirrorRound()
  dispatchSharedEvent('mirror-answer', { roundId: round.id, kind: round.intruder })
  debugSolveF() // salle F : hélice coupée, bassin vidé au seuil (escalier vers le -2)
  // Fin du jeu : tableaux remplis sauf une photo du -2, déjà dans l'appareil
  void applyEndingTest()
  console.log('[dev] énigmes à deux réussies, ascenseur débloqué')
}
