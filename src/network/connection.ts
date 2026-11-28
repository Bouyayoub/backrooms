import { SERVER_URL } from './networkConfig'
import { setRemoteState, clearRemoteState, type RemoteState } from './remotePlayerState'
import { dispatchSharedEvent, type EventPayload } from './sharedEvents'

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error'
export type ConnectionRole = 'host' | 'guest'

type Listener = () => void
type JoinListener = () => void

let socket: WebSocket | null = null
let status: ConnectionStatus = 'idle'
let roomCode: string | null = null
let role: ConnectionRole | null = null
let presenceCount = 0
let errorMessage: string | null = null
const listeners = new Set<Listener>()
const joinListeners = new Set<JoinListener>()
// A rejoint la partie d'un autre (au moins une fois depuis le lancement) :
// le monde n'est plus le sien, il ne doit pas écraser sa sauvegarde
let joinedOther = false
// Capture de l'état du monde (voir captureWorld) : au lieu de partir vers
// l'autre joueur, les événements s'empilent ici
let captured: [name: string, payload: EventPayload][] | null = null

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

// Appelé côté hôte quand l'autre joueur vient d'arriver dans la room (voir
// plus bas) — c'est le signal pour les modules de gameplay (porte, tableau...)
// de renvoyer l'état actuel en entier, pour qu'un joueur qui rejoint en
// cours de partie retrouve le monde à jour plutôt que vide.
export function onPeerJoined(listener: JoinListener) {
  joinListeners.add(listener)
  return () => joinListeners.delete(listener)
}

export function hasJoinedOther() {
  return joinedOther
}

// L'état complet du monde, sous la forme des événements qu'on enverrait à un
// joueur qui rejoint : c'est aussi ce qu'on sauvegarde (voir save/)
export function captureWorld() {
  captured = []
  try {
    joinListeners.forEach((listener) => listener())
    return captured
  } finally {
    captured = null
  }
}
export function isCapturingWorld() {
  return captured !== null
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

// Explications des refus du serveur, selon le code de fermeture qu'il envoie
const CLOSE_MESSAGES: Record<number, string> = {
  4001: 'Cette partie est déjà complète (2 joueurs). Si tu viens d’être déconnecté, réessaie dans 30 secondes.',
  4002: 'Code invalide : il fait 5 caractères (lettres et chiffres).',
  4003: 'Connexion coupée : trop de messages envoyés.',
  4004: 'Le serveur est plein pour le moment, réessaie plus tard.',
}

export function connectToRoom(code: string, asRole: ConnectionRole) {
  detachSocket()
  if (asRole === 'guest') joinedOther = true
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
      const nextCount = (data as { count: number }).count
      // Détecte l'instant précis où l'autre joueur arrive (1 -> 2), pas
      // simplement "on est déjà à 2" (sinon ça se redéclencherait à chaque
      // message de présence une fois connecté).
      const peerJustJoined = presenceCount < 2 && nextCount >= 2
      presenceCount = nextCount
      notify()
      // Seul l'hôte renvoie l'état complet : le monde partagé est le sien
      // (voir la note de conception sur le "renfort"). Si les deux le
      // faisaient, l'état circulerait deux fois pour rien.
      if (peerJustJoined && role === 'host') {
        joinListeners.forEach((listener) => listener())
      }
    } else if (type === 'state') {
      // Le seul autre joueur possible dans la room est celui d'en face : le
      // serveur ne relaie jamais un message à son propre expéditeur.
      setRemoteState(data as RemoteState)
    } else if (type === 'event') {
      const { name, payload } = data as { name: string; payload: EventPayload }
      dispatchSharedEvent(name, payload)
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

  ws.onclose = (event) => {
    socket = null
    clearRemoteState()
    // Refus volontaire du serveur (voir les codes 4001-4004 de server/index.js)
    const refusal = CLOSE_MESSAGES[event.code]
    if (refusal) {
      status = 'error'
      errorMessage = refusal
      presenceCount = 0
      notify()
      return
    }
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

// Prévient l'autre joueur d'un changement dans le monde partagé (porte
// ouverte, objectif trouvé...) — voir sharedEvents.ts pour le côté
// réception.
export function broadcastEvent(name: string, payload: EventPayload) {
  if (captured) {
    captured.push([name, payload])
    return
  }
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'event', name, payload }))
  }
}
