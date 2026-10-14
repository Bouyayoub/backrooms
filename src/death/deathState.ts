import { LOCK_AT, RESPAWN_PROMPT_DELAY } from './jumpscareConfig'

// Mort du joueur local : système générique (néons de l'énigme 8 aujourd'hui,
// monstre au bruit plus tard). Déroulé :
//   'alive' → 'jumpscare' : une courte marge où le joueur bouge encore, puis
//             commandes bloquées et le monstre surgit
//           → 'blackout'  : écran noir, le joueur réapparaît quand il veut
//           → réapparition au point de départ, appareil photo vidé → 'alive'
// Le déroulé dans le temps est piloté par DeathDirector.
//
// Pour l'instant, l'autre joueur n'est pas concerné : il continue et doit
// revenir à pied au spawn (idée future : animation de "folie" chez lui).

export type DeathPhase = 'alive' | 'jumpscare' | 'blackout'

// Mise en scène du jumpscare, calculée au moment où tout se bloque (le
// joueur a pu bouger pendant la marge) : où placer le monstre, et ce que la
// cause de la mort doit faire à la révélation (ex: rallumer un néon).
export type JumpscarePlacement = {
  monsterX: number
  monsterZ: number
  onReveal?: () => void
  // Appelé à la réapparition, pour remettre en ordre ce que onReveal a fait
  onEnd?: () => void
}

export type JumpscareSetup = {
  place: () => JumpscarePlacement
}

type Listener = () => void

let phase: DeathPhase = 'alive'
let phaseStartedAt = 0
let setup: JumpscareSetup | null = null
let placement: JumpscarePlacement | null = null
let respawnRequested = false
const listeners = new Set<Listener>()

function setPhase(next: DeathPhase) {
  phase = next
  phaseStartedAt = performance.now()
  listeners.forEach((listener) => listener())
}

export function subscribeDeath(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getDeathPhase() {
  return phase
}

// Dès l'instant de la mort (appareil photo, interactions...)
export function isPlayerDead() {
  return phase !== 'alive'
}

// Déplacements et regard bloqués : après la courte marge du jumpscare
export function isPlayerLocked() {
  if (phase === 'blackout') return true
  return phase === 'jumpscare' && getPhaseElapsed() >= LOCK_AT
}

// Secondes écoulées depuis le début de la phase en cours
export function getPhaseElapsed() {
  return (performance.now() - phaseStartedAt) / 1000
}

// null tant que le jumpscare n'a pas été mis en place (voir placeJumpscare)
export function getJumpscare() {
  return placement
}

// Sans mise en scène (setup null) : écran noir directement.
export function triggerDeath(next: JumpscareSetup | null) {
  if (phase !== 'alive') return
  setup = next
  placement = null
  respawnRequested = false
  setPhase(next ? 'jumpscare' : 'blackout')
}

export function placeJumpscare() {
  if (!placement && setup) placement = setup.place()
}

export function startBlackout() {
  if (phase === 'jumpscare') setPhase('blackout')
}

// Clic / touche sur l'écran de mort. Ignoré tant que le message n'est pas
// affiché (évite de repartir sans l'avoir vu, touche encore enfoncée...).
export function canRespawn() {
  return phase === 'blackout' && getPhaseElapsed() >= RESPAWN_PROMPT_DELAY
}

export function requestRespawn() {
  if (canRespawn()) respawnRequested = true
}

export function consumeRespawnRequest() {
  const requested = respawnRequested
  respawnRequested = false
  return requested
}

export function finishDeath() {
  placement?.onEnd?.()
  placement = null
  setup = null
  setPhase('alive')
}
