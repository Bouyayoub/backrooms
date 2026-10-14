import { playButtonClick } from '../audio/soundManager'
import { broadcastEvent, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { getRemoteState, getRemoteStateAge } from '../network/remotePlayerState'

// Énigme 8 : le couloir des néons.
// - Tant qu'un des deux boutons (un à chaque bout) est maintenu, tous les
//   néons sont allumés.
// - Quand plus personne ne tient, après START_DELAY secondes, les néons
//   s'éteignent un par un, en partant du bouton qu'on vient de lâcher :
//   l'obscurité "poursuit" celui qui traverse. Chacun grésille pendant
//   WARNING_DURATION avant de s'éteindre.
// Seul, on ne peut pas traverser avant d'être rattrapé : il faut qu'un
// joueur tienne pendant que l'autre traverse, puis l'inverse.
//
// Pas d'import de zoneConfig ici (même précaution que syncButtonsState).

export type NeonButtonId = 'near' | 'far'
export type NeonState = 'on' | 'warning' | 'off'

export const NEON_COUNT = 8
export const START_DELAY = 1
export const EXTINCTION_INTERVAL = 0.5
export const WARNING_DURATION = 0.4

// Au-delà, l'autre joueur est considéré comme déconnecté (voir
// syncButtonsState) : il ne tient plus son bouton.
const REMOTE_TIMEOUT_MS = 2000

let localHeld: NeonButtonId | null = null
const remoteHeld = new Set<NeonButtonId>()
let ghostHeld: NeonButtonId | null = null

// Calendrier d'extinction : null tant que personne n'a jamais allumé (le
// couloir est noir au départ), sinon l'heure (s) du relâchement et le côté.
let releasedAt: number | null = null
let releasedFrom: NeonButtonId = 'near'
let wasHeld = false
let lastHeld: NeonButtonId = 'near'

// Néon rallumé de force pendant un jumpscare (voir NeonCorridor)
let revealIndex: number | null = null

function isRemoteConnected() {
  return getRemoteState() !== null && getRemoteStateAge() < REMOTE_TIMEOUT_MS
}

export function isNeonButtonHeld(id: NeonButtonId) {
  return localHeld === id || ghostHeld === id || (remoteHeld.has(id) && isRemoteConnected())
}

export function setLocalNeonButtonHeld(id: NeonButtonId, held: boolean) {
  if (held === (localHeld === id)) return
  localHeld = held ? id : null
  if (held) playButtonClick()
  broadcastEvent('neon-button', { id, held })
}

onSharedEvent('neon-button', (payload) => {
  const id = payload.id as NeonButtonId
  if (payload.held) remoteHeld.add(id)
  else remoteHeld.delete(id)
})

onPeerJoined(() => {
  if (localHeld) broadcastEvent('neon-button', { id: localHeld, held: true })
})

// Appelé chaque frame (voir NeonCorridor) : repère le moment où plus
// personne ne tient, et de quel côté. Chaque joueur le calcule de son côté
// à partir des boutons tenus (à une latence réseau près).
export function updateNeons(now: number) {
  const nearHeld = isNeonButtonHeld('near')
  const farHeld = isNeonButtonHeld('far')
  const held = nearHeld || farHeld
  if (held) {
    // Si les deux sont tenus, le dernier lâché décidera du côté
    if (nearHeld !== farHeld) lastHeld = nearHeld ? 'near' : 'far'
    releasedAt = null
  } else if (wasHeld) {
    releasedAt = now
    releasedFrom = lastHeld
  }
  wasHeld = held
}

function isAnyHeld() {
  return wasHeld
}

export function getNeonState(index: number, now: number): NeonState {
  if (revealIndex === index) return 'on'
  if (isAnyHeld()) return 'on'
  if (releasedAt === null) return 'off'
  // Ordre d'extinction : depuis le bouton lâché (index 0 = côté "near")
  const order = releasedFrom === 'near' ? index : NEON_COUNT - 1 - index
  const offAt = releasedAt + START_DELAY + order * EXTINCTION_INTERVAL
  if (now < offAt - WARNING_DURATION) return 'on'
  if (now < offAt) return 'warning'
  return 'off'
}

export function isNeonRevealed(index: number) {
  return revealIndex === index
}

export function setNeonReveal(index: number | null) {
  revealIndex = index
}

// --- Debug (touche Digit8 = "_" en AZERTY, voir NeonCorridor.tsx) ---------
export function getGhostNeonButton() {
  return ghostHeld
}

export function setGhostNeonButton(id: NeonButtonId | null) {
  ghostHeld = id
}
