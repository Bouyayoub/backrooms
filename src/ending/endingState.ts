import { broadcastEvent } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { closeBoard, isBoardOpen } from '../board/boardState'
import { isGameComplete } from '../board/objectiveProgress'
import { closeGallery, closeViewfinder } from '../photo/photoState'
import { setWorldSilenced } from '../audio/masterVolume'
import { playBoardPin, startEndingHum, stopEndingHum } from '../audio/soundManager'

// FIN DU JEU : tous les objets des trois étages sont trouvés. Déclenchée par
// le joueur qui dépose la dernière photo (voir board/deposit), chez les deux.
//
// Une courte cinématique précède le dossier de fin (EndScreen) :
//   pin    la dernière photo se punaise sur le tableau (tableau ouvert seulement)
//   hum    un bourdonnement de néon monte, l'image vacille
//   black  coupure nette : noir et silence
//   dossier le dossier d'expédition se remplit (voir EndScreen)
// Le monde continue derrière, mais on ne l'entend plus jusqu'à la fermeture.
// On peut ensuite rester explorer cette partie, ou rejoindre celle d'un
// autre joueur ; le dossier se rouvre depuis le menu pause.

export type EndingPhase = 'idle' | 'pin' | 'hum' | 'black' | 'dossier'

const PIN_MS = 1800
const HUM_MS = 4000
const BLACK_MS = 1500

type EndingSnapshot = {
  phase: EndingPhase
  // Objectifs validés par le dernier dépôt : leur case est mise en avant
  lastObjectives: string[]
  // Dossier rouvert depuis le menu pause : affiché tout de suite rempli
  replay: boolean
}

let snapshot: EndingSnapshot = { phase: 'idle', lastObjectives: [], replay: false }
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: Partial<EndingSnapshot>) {
  snapshot = { ...snapshot, ...next }
  listeners.forEach((listener) => listener())
}

export function subscribeEnding(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getEnding() {
  return snapshot
}

// Un écran de fin (ou sa cinématique) est en cours : le joueur ne bouge plus
export function isEndingShown() {
  return snapshot.phase !== 'idle'
}

// Pour le menu pause : « Exploration terminée »
export function isExplorationComplete() {
  return isGameComplete()
}

function after(ms: number, next: () => void) {
  clearTimeout(timer)
  timer = setTimeout(next, ms)
}

function toBlack() {
  stopEndingHum()
  setWorldSilenced(true)
  set({ phase: 'black' })
  after(BLACK_MS, () => set({ phase: 'dossier' }))
}

function toHum() {
  set({ phase: 'hum' })
  startEndingHum(HUM_MS / 1000)
  after(HUM_MS, toBlack)
}

function start(lastObjectives: string[]) {
  if (isEndingShown()) return
  closeViewfinder({ putAway: false, force: true })
  closeGallery()
  // Tableau ouvert : la dernière photo s'y punaise d'abord
  if (isBoardOpen() && lastObjectives.length > 0) {
    set({ phase: 'pin', lastObjectives, replay: false })
    window.setTimeout(() => playBoardPin(), 250)
    after(PIN_MS, toHum)
  } else {
    set({ lastObjectives, replay: false })
    toHum()
  }
}

export function finishGame(lastObjectives: string[]) {
  broadcastEvent('game-complete', { lastObjectives })
  start(lastObjectives)
}
onSharedEvent('game-complete', (payload) => {
  const { lastObjectives } = (payload ?? {}) as { lastObjectives?: string[] }
  start(Array.isArray(lastObjectives) ? lastObjectives : [])
})

// Menu pause : revoir le dossier (déjà rempli, sans cinématique)
export function reopenDossier() {
  if (isEndingShown() || !isGameComplete()) return
  setWorldSilenced(true, 0.4)
  set({ phase: 'dossier', replay: true })
}

// « Continuer d'explorer » : retour dans le monde, qu'on entend de nouveau
export function closeEnding() {
  if (!isEndingShown()) return
  clearTimeout(timer)
  stopEndingHum()
  closeBoard()
  setWorldSilenced(false, 1.2)
  set({ phase: 'idle', lastObjectives: [], replay: false })
}
