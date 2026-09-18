const state = {
  crouchKeyboard: false,
  crouchTouch: false,
  jumpPending: false,
}

export function setCrouchKeyboard(active: boolean) {
  state.crouchKeyboard = active
}

export function setCrouchTouch(active: boolean) {
  state.crouchTouch = active
}

export function isCrouching(): boolean {
  return state.crouchKeyboard || state.crouchTouch
}

// Le saut est un événement ponctuel (pas un état maintenu) : on le met en
// attente, et PlayerController le "consomme" une fois par frame.
export function requestJump() {
  state.jumpPending = true
}

export function consumeJumpRequest(): boolean {
  if (!state.jumpPending) return false
  state.jumpPending = false
  return true
}
