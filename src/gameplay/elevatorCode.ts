import { broadcastEvent, getConnectionRole, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { seededRandom } from './mirrorState'

// Énigme 5 : le code de l'ascenseur (au bout du hub), CODE_LENGTH
// caractères tirés au hasard à chaque partie. Chaque salle de code en révèle
// une moitié une fois son casse-tête résolu :
// - partie 'a' (salle C, branche gauche) : caractères 1 et 2
// - partie 'b' (code-b-room, branche droite) : caractères 3 et 4
// Le code de l'hôte fait foi (même principe que l'énigme 7).

export const CODE_LENGTH = 4
export type CodePart = 'a' | 'b'
export const CODE_PART_RANGE: Record<CodePart, [number, number]> = {
  a: [0, 2],
  b: [2, 4],
}

// Sans les caractères qui se confondent sur une photo floue ou sombre :
// 0/O/Q/D, 1/I, 5/S, 8/B
export const CODE_ALPHABET = '234679ACEFGHJKLMNPRTUVWXYZ'

// Dev uniquement : ce code ouvre aussi l'ascenseur, pour tester sans refaire
// l'énigme 5. Son "S" ne fait pas partie de l'alphabet : le clavier
// l'ajoute à ses touches en dev (voir KEYPAD_CHARS).
export const DEBUG_ELEVATOR_CODE = import.meta.env.DEV ? 'TEST' : null

// Touches du clavier de l'ascenseur
export const KEYPAD_CHARS = [...new Set(CODE_ALPHABET + (DEBUG_ELEVATOR_CODE ?? ''))].join('')

function generateCode(seed: number) {
  const random = seededRandom(seed)
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]).join('')
}

type Listener = () => void
const listeners = new Set<Listener>()

export function subscribeElevatorCode(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let seed = Math.floor(Math.random() * 2 ** 31)
let code = generateCode(seed)

export function getElevatorCode() {
  return code
}

if (import.meta.env.DEV) console.log(`[debug] énigme 5 : code de l'ascenseur = ${code}`)

onPeerJoined(() => {
  broadcastEvent('elevator-code', { seed })
})

onSharedEvent('elevator-code', (payload) => {
  if (getConnectionRole() === 'host') return
  seed = Number(payload.seed)
  code = generateCode(seed)
  listeners.forEach((listener) => listener())
})
