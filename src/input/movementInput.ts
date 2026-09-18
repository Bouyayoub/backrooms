export type MovementVector = { x: number; z: number }

// x : gauche(-1)/droite(+1) — z : avant(-1)/arrière(+1)
const keyboardVector: MovementVector = { x: 0, z: 0 }
const joystickVector: MovementVector = { x: 0, z: 0 }

export function setKeyboardVector(x: number, z: number) {
  keyboardVector.x = x
  keyboardVector.z = z
}

export function setJoystickVector(x: number, z: number) {
  joystickVector.x = x
  joystickVector.z = z
}

// Combine les deux sources et limite la magnitude à 1, au cas où les deux
// seraient actives en même temps (ex: test au clavier + souris sur le joystick).
export function getMovementVector(out: MovementVector): MovementVector {
  let x = keyboardVector.x + joystickVector.x
  let z = keyboardVector.z + joystickVector.z
  const length = Math.hypot(x, z)
  if (length > 1) {
    x /= length
    z /= length
  }
  out.x = x
  out.z = z
  return out
}
