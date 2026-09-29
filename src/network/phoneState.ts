type Listener = () => void

let open = false
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribePhoneMenu(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isPhoneMenuOpen() {
  return open
}

export function openPhoneMenu() {
  if (open) return
  open = true
  notify()
}

// Ne coupe pas la connexion : fermer l'écran ne doit pas raccrocher, on
// continue à jouer ensemble derrière. Voir disconnectFromRoom() pour ça.
export function closePhoneMenu() {
  if (!open) return
  open = false
  notify()
}
