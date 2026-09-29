import { SERVER_URL } from './networkConfig'
import { setRemoteState, clearRemoteState, type RemoteState } from './remotePlayerState'

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error'
export type ConnectionRole = 'host' | 'guest'

type Listener = () => void

let socket: WebSocket | null = null
let status: ConnectionStatus = 'idle'
let roomCode: string | null = null
let role: ConnectionRole | null = null
let presenceCount = 0
let errorMessage: string | null = null
const listeners = new Set<Listener>()

function notify() {
  listeners.forEach((listener) => listener())
}

export function subscribeConnection(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getConnectionStatus() {
  return status
}

export function getRoomCode() {
  return roomCode
}

// Qui a créé la room (host) vs qui l'a rejointe avec un code (guest) —
// distinct du statut de connexion pour survivre à une fermeture/réouverture
// du menu téléphone (le composant, lui, est démonté puis remonté).
export function getConnectionRole() {
  return role
}

// Nombre de joueurs dans la room (soi-même compris) : 1 tant qu'on attend
// l'autre, 2 une fois le renfort arrivé.
export function getPresenceCount() {
  return presenceCount
}

export function getConnectionError() {
  return errorMessage
}

function detachSocket() {
  if (!socket) return
  // Sans ça, la fermeture volontaire ci-dessous déclencherait quand même
  // le onclose, qui repasserait le statut à "idle" une seconde fois.
  socket.onopen = null
  socket.onmessage = null
  socket.onerror = null
  socket.onclose = null
  socket.close()
  socket = null
}

export function connectToRoom(code: string, asRole: ConnectionRole) {
  detachSocket()
  status = 'connecting'
  roomCode = code
  role = asRole
  presenceCount = 0
  errorMessage = null
  clearRemoteState()
  notify()

  const ws = new WebSocket(`${SERVER_URL}/room/${code}`)
  socket = ws

  ws.onopen = () => {
    status = 'connected'
    notify()
  }

  ws.onmessage = (event) => {
    let data: unknown
    try {
      data = JSON.parse(event.data)
    } catch {
      return
    }
    if (typeof data !== 'object' || data === null) return
    const type = (data as { type?: unknown }).type

    if (type === 'presence') {
      presenceCount = (data as { count: number }).count
      notify()
    } else if (type === 'state') {
      // Le seul autre joueur possible dans la room est celui d'en face : le
      // serveur ne relaie jamais un message à son propre expéditeur.
      setRemoteState(data as RemoteState)
    }
  }

  ws.onerror = () => {
    status = 'error'
    // Le service gratuit s'endort après une pause : la première tentative
    // après une inactivité peut échouer le temps qu'il se réveille (~1 min).
    errorMessage =
      'Connexion impossible. Vérifie le code, ou réessaie dans une minute si le serveur dormait.'
    notify()
  }

  ws.onclose = () => {
    socket = null
    clearRemoteState()
    if (status !== 'error') {
      status = 'idle'
      roomCode = null
      role = null
      notify()
    }
  }
}

// Déconnexion volontaire (bouton "Annuler"/"Se déconnecter" du téléphone)
export function disconnectFromRoom() {
  detachSocket()
  status = 'idle'
  roomCode = null
  role = null
  presenceCount = 0
  errorMessage = null
  clearRemoteState()
  notify()
}

// Publie l'état du joueur local (voir NetworkSync), silencieusement ignoré
// si la connexion n'est pas encore ouverte.
export function sendState(data: RemoteState) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'state', ...data }))
  }
}
