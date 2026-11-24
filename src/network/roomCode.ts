// Alphabet sans caractères ambigus à l'oral ou à l'écrit (pas de 0/O, 1/I/L)
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 5

// Le code de cette partie : tiré une fois, puis gardé avec la sauvegarde (le
// coéquipier peut revenir avec le même code)
let gameCode: string | null = null
export function getGameCode() {
  gameCode ??= generateRoomCode()
  return gameCode
}
export function restoreGameCode(code: unknown) {
  if (typeof code === 'string' && code.length === CODE_LENGTH) gameCode = code
}

function generateRoomCode(): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return code
}
