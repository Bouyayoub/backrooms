import { playHeavyDoorOpen } from '../audio/soundManager'
import { broadcastEvent, getConnectionRole, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'

// Énigme 7 : les salles miroir.
// - Deux salles de mémoire (A au nord, B au sud) contiennent chacune
//   MEMORY_SLOTS objets. Elles sont noires, et ne s'allument (LIT_DURATION
//   secondes) que si chacune a un joueur sur sa plaque au même moment : il
//   faut se séparer.
// - La salle du choix présente 4 candidats ; un seul (l'intrus) n'était dans
//   AUCUNE des deux salles. Chaque joueur ne peut en éliminer qu'une partie :
//   il faut combiner les deux souvenirs.
// - Réponse : les deux joueurs face à face sur les deux plaques du même
//   socle (une de chaque côté) pendant ANSWER_DURATION secondes. Bon objet = porte ouverte ; mauvais = alarme
//   et nouvelle distribution.
//
// Pas d'import de zoneConfig ici (même précaution que syncButtonsState).

export const OBJECT_KIND_COUNT = 10
export const CANDIDATE_COUNT = 4
export const MEMORY_SLOTS = 6
export const LIT_DURATION = 10
export const ANSWER_DURATION = 2
export const ALARM_DURATION = 5
// Nombre de dispositions possibles des objets dans une salle de mémoire
// (voir MEMORY_LAYOUTS dans mirrorConfig)
export const LAYOUT_SET_COUNT = 10

export type MirrorRound = {
  id: number
  seed: number
  // Indices de "sortes" d'objets (voir MIRROR_OBJECT_KINDS)
  candidates: number[]
  intruder: number
  roomA: number[]
  roomB: number[]
  // Disposition tirée pour chaque salle (index dans MEMORY_LAYOUTS)
  layoutA: number
  layoutB: number
}

// Générateur pseudo-aléatoire à graine (mulberry32) : à partir de la même
// graine, les deux joueurs obtiennent exactement la même distribution, sans
// avoir à s'envoyer toute la liste des objets.
export function seededRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(items: T[], random: () => number) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

// Répartition : parmi les 3 candidats qui ne sont pas l'intrus, x n'est que
// dans A, y que dans B, z dans les deux. Seul, A élimine x et z (il reste y
// et l'intrus), B élimine y et z (il reste x et l'intrus) : chacun a une
// moitié de la réponse. Le reste des salles est complété par des objets qui
// ne sont pas candidats (des leurres).
export function generateRound(id: number, seed: number): MirrorRound {
  const random = seededRandom(seed)
  const kinds = shuffle(
    Array.from({ length: OBJECT_KIND_COUNT }, (_, i) => i),
    random,
  )
  const candidates = kinds.slice(0, CANDIDATE_COUNT)
  const fillers = kinds.slice(CANDIDATE_COUNT)
  const intruder = candidates[Math.floor(random() * CANDIDATE_COUNT)]
  const [x, y, z] = shuffle(
    candidates.filter((kind) => kind !== intruder),
    random,
  )
  const fillerCount = MEMORY_SLOTS - 2
  return {
    id,
    seed,
    candidates,
    intruder,
    roomA: shuffle([x, z, ...shuffle(fillers, random).slice(0, fillerCount)], random),
    roomB: shuffle([y, z, ...shuffle(fillers, random).slice(0, fillerCount)], random),
    layoutA: Math.floor(random() * LAYOUT_SET_COUNT),
    layoutB: Math.floor(random() * LAYOUT_SET_COUNT),
  }
}

function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}

// Graine de la distribution suivante, déduite de la précédente : les deux
// joueurs passent à la même nouvelle distribution sans rien s'envoyer.
function nextSeed(seed: number) {
  return Math.floor(seededRandom(seed ^ 0x5bd1e995)() * 2 ** 31)
}

type Listener = () => void
const listeners = new Set<Listener>()
function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeMirror(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let round = generateRound(0, randomSeed())
let solved = false
let litUntil = 0
let bothWerePresent = false
let alarmUntil = 0
// Après une mauvaise réponse, les joueurs sont encore sur la plaque : on
// attend qu'ils en descendent avant d'accepter une nouvelle réponse (sinon
// l'objet de la nouvelle distribution serait validé aussitôt, sans être
// retourné mémoriser).
let awaitingRelease = false
const answerProgress = Array<number>(CANDIDATE_COUNT).fill(0)

export function getMirrorRound() {
  return round
}

export function isMirrorSolved() {
  return solved
}

// Secondes écoulées : performance.now() / 1000, passé par l'appelant
export function isMemoryLit(now: number) {
  return now < litUntil
}

export function isAlarmActive(now: number) {
  return now < alarmUntil
}

export function getAnswerProgress(index: number) {
  return answerProgress[index]
}

function setRound(next: MirrorRound) {
  round = next
  answerProgress.fill(0)
  notify()
}

// Appelé chaque frame (voir MirrorPuzzle) avec la présence de quelqu'un sur
// chaque plaque de mémoire et, pour chaque socle, si les DEUX joueurs sont
// sur ses deux plaques (un de chaque côté).
export function updateMirror(
  now: number,
  delta: number,
  memoryPresence: { a: boolean; b: boolean },
  agreement: boolean[],
) {
  // Allumage sur le front montant "un joueur dans chaque salle" : il faut
  // ressortir et revenir pour rallumer, pas rester indéfiniment dessus.
  const bothPresent = memoryPresence.a && memoryPresence.b
  if (bothPresent && !bothWerePresent && !isMemoryLit(now)) litUntil = now + LIT_DURATION
  bothWerePresent = bothPresent

  if (solved) return
  if (awaitingRelease) {
    if (agreement.some(Boolean)) return
    awaitingRelease = false
  }
  agreement.forEach((agreed, index) => {
    answerProgress[index] = agreed ? Math.min(1, answerProgress[index] + delta / ANSWER_DURATION) : 0
  })
  const answered = answerProgress.findIndex((progress) => progress >= 1)
  if (answered !== -1) {
    // Numéro lu AVANT d'appliquer : une mauvaise réponse passe aussitôt à la
    // distribution suivante (round.id + 1). Envoyé avec ce nouveau numéro,
    // le message était ignoré par l'autre joueur, resté sur l'ancienne : les
    // deux parties se séparaient (objets différents, épreuve réussie d'un
    // seul côté).
    const roundId = round.id
    const kind = round.candidates[answered]
    applyAnswer(roundId, kind, now)
    broadcastEvent('mirror-answer', { roundId, kind })
  }
}

// Ignorée si elle porte sur une distribution déjà passée : les deux joueurs
// détectent la même réponse presque en même temps, chacun l'applique une
// seule fois.
function applyAnswer(roundId: number, kind: number, now: number) {
  if (solved || roundId !== round.id) return
  if (kind === round.intruder) {
    solved = true
    // Même porte coulissante (et même son) que les énigmes 2 et 3
    playHeavyDoorOpen()
    answerProgress.fill(0)
    notify()
    return
  }
  alarmUntil = now + ALARM_DURATION
  litUntil = 0
  awaitingRelease = true
  setRound(generateRound(round.id + 1, nextSeed(round.seed)))
}

onSharedEvent('mirror-answer', (payload) => {
  applyAnswer(Number(payload.roundId), Number(payload.kind), performance.now() / 1000)
})

// La distribution de l'hôte fait foi : un joueur qui rejoint reprend la
// sienne (et l'état résolu).
onPeerJoined(() => {
  broadcastEvent('mirror-round', { id: round.id, seed: round.seed, solved })
})

onSharedEvent('mirror-round', (payload) => {
  if (getConnectionRole() === 'host') return
  if (payload.solved) solved = true
  setRound(generateRound(Number(payload.id), Number(payload.seed)))
})

// --- Debug (touche de debug A, voir MirrorPuzzle.tsx) ----------
// Le fantôme joue le rôle du coéquipier : il occupe l'autre salle de
// mémoire, et rejoint le socle sur lequel on se tient.
let ghostActive = false

export function isMirrorGhostActive() {
  return ghostActive
}

export function setMirrorGhostActive(active: boolean) {
  ghostActive = active
}

// --- Éclairage (voir CeilingGrid getPower) ----------------------------------

// Salles de mémoire : noires, sauf pendant les LIT_DURATION secondes
export function memoryRoomPower() {
  return isMemoryLit(performance.now() / 1000) ? 1 : 0
}

// Salle du choix : clignote pendant l'alarme
export function choiceRoomPower() {
  const now = performance.now() / 1000
  if (!isAlarmActive(now)) return 1
  return Math.sin(now * 18) > 0 ? 1 : 0.15
}
