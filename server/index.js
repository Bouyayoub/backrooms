import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

// Render (et la plupart des hébergeurs) fournissent le port via cette
// variable d'environnement ; 1999 est juste pour tester en local.
const PORT = process.env.PORT || 1999

// ---------------------------------------------------------------------------
// Limites de sécurité (le serveur est public : n'importe qui peut s'y
// connecter, pas seulement le jeu)
// ---------------------------------------------------------------------------

// Une partie se joue à deux : un 3e socket est refusé
const MAX_PLAYERS_PER_ROOM = 2
// Taille maximale d'un message. Le plus gros message du jeu (un événement du
// monde partagé) fait quelques centaines d'octets ; ws accepte 100 Mo par
// défaut, de quoi saturer la mémoire du serveur gratuit.
const MAX_PAYLOAD = 64 * 1024
// Garde-fous globaux : connexions simultanées au total et par adresse IP
const MAX_CONNECTIONS = 400
const MAX_CONNECTIONS_PER_IP = 6
// Débit : "seau de jetons". Chaque message coûte un jeton ; le seau se
// remplit de RATE_PER_SECOND jetons par seconde, jusqu'à RATE_BURST. Le jeu
// envoie ~15 messages/s (position) + quelques événements, et une rafale à
// l'arrivée du coéquipier (l'hôte renvoie tout l'état du monde) : la rafale
// de 600 laisse une grosse marge.
const RATE_PER_SECOND = 120
const RATE_BURST = 600
// Toutes les 15 s, on vérifie que chaque socket répond encore (ping/pong).
// Sinon un joueur dont le réseau a coupé (téléphone qui change de Wi-Fi)
// occuperait sa place jusqu'au délai TCP, et sa reconnexion serait refusée
// comme "3e joueur".
const HEARTBEAT_MS = 15_000

// Même alphabet et même longueur que src/network/roomCode.ts
const ROOM_CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/

// Sites autorisés à ouvrir une connexion (en-tête Origin, envoyé par le
// navigateur et impossible à falsifier depuis une page web). La variable
// ALLOWED_ORIGINS (séparées par des virgules) permet d'en ajouter depuis le
// tableau de bord Render sans redéployer de code.
const ALLOWED_ORIGINS = new Set([
  'https://backrooms-ruby.vercel.app',
  ...(process.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
])
const ALLOWED_ORIGIN_PATTERNS = [
  // itch.io sert les jeux HTML depuis ses propres sous-domaines
  /^https:\/\/([a-z0-9-]+\.)*itch\.zone$/,
  /^https:\/\/([a-z0-9-]+\.)*itch\.io$/,
  // Développement : vite sur la machine ou sur le réseau local
  /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/,
]
function isAllowedOrigin(origin) {
  if (!origin) return false
  return ALLOWED_ORIGINS.has(origin) || ALLOWED_ORIGIN_PATTERNS.some((re) => re.test(origin))
}

// Codes de fermeture lus par le client (src/network/connection.ts) pour
// afficher la bonne explication. 4000-4999 = plage libre pour les applis.
const CLOSE_INVALID_CODE = 4002
const CLOSE_ROOM_FULL = 4001
const CLOSE_TOO_FAST = 4003
const CLOSE_SERVER_FULL = 4004

// ---------------------------------------------------------------------------

// Une "room" = une partie, identifiée par le code que le joueur A obtient au
// téléphone dans le jeu, et que le joueur B saisit pour le rejoindre. On
// garde un Set de connexions par code de room.
const rooms = new Map()
// Nombre de connexions ouvertes par adresse IP
const connectionsPerIp = new Map()

// Un petit serveur HTTP classique, sur lequel les WebSocket viennent se
// greffer. Répondre sur GET / sert aussi de vérification de bonne santé
// pour l'hébergeur (Render y envoie une requête pour savoir si ça tourne).
const httpServer = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('Serveur coop Backrooms : en ligne\n')
})

const wss = new WebSocketServer({
  server: httpServer,
  maxPayload: MAX_PAYLOAD,
  // Filtre AVANT d'accepter la connexion : un site non autorisé reçoit un
  // simple refus HTTP 403, sans jamais ouvrir de WebSocket
  verifyClient: ({ origin }) => isAllowedOrigin(origin),
})

// Derrière Render, l'adresse vue par Node est celle de leur proxy : la vraie
// est la première de l'en-tête X-Forwarded-For
function clientIp(request) {
  const forwarded = request.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded) return forwarded.split(',')[0].trim()
  return request.socket.remoteAddress ?? 'inconnue'
}

function roomCodeFromUrl(url) {
  // On attend une connexion à /room/LECODE
  const match = /^\/room\/([^/?]+)/.exec(url ?? '')
  return match ? match[1] : null
}

function broadcastPresence(roomCode) {
  const sockets = rooms.get(roomCode)
  if (!sockets) return
  const message = JSON.stringify({ type: 'presence', count: sockets.size })
  sockets.forEach((socket) => socket.send(message))
}

wss.on('connection', (socket, request) => {
  // Sans écouteur 'error', une erreur sur un socket (message trop gros,
  // trame invalide...) ferait planter tout le serveur. ws ferme ensuite le
  // socket de lui-même, ce qui déclenche 'close' plus bas.
  socket.on('error', (err) => console.log(`erreur socket : ${err.message}`))

  const roomCode = roomCodeFromUrl(request.url)
  if (!roomCode || !ROOM_CODE.test(roomCode)) {
    socket.close(CLOSE_INVALID_CODE, 'code de room invalide')
    return
  }

  const ip = clientIp(request)
  if (wss.clients.size > MAX_CONNECTIONS || (connectionsPerIp.get(ip) ?? 0) >= MAX_CONNECTIONS_PER_IP) {
    socket.close(CLOSE_SERVER_FULL, 'serveur plein')
    return
  }

  const existing = rooms.get(roomCode)
  if (existing && existing.size >= MAX_PLAYERS_PER_ROOM) {
    console.log(`[${roomCode}] refusé : partie complète`)
    socket.close(CLOSE_ROOM_FULL, 'partie complète')
    return
  }

  // La connexion est acceptée : on la compte et on l'ajoute à sa room
  connectionsPerIp.set(ip, (connectionsPerIp.get(ip) ?? 0) + 1)
  if (!rooms.has(roomCode)) rooms.set(roomCode, new Set())
  const sockets = rooms.get(roomCode)
  sockets.add(socket)
  console.log(`[${roomCode}] connexion (${sockets.size} présent(s))`)
  broadcastPresence(roomCode)

  socket.isAlive = true
  socket.on('pong', () => {
    socket.isAlive = true
  })

  let tokens = RATE_BURST
  let lastRefill = Date.now()

  socket.on('message', (data, isBinary) => {
    // Seau de jetons : on rajoute ceux gagnés depuis le dernier message
    const now = Date.now()
    tokens = Math.min(RATE_BURST, tokens + ((now - lastRefill) / 1000) * RATE_PER_SECOND)
    lastRefill = now
    if (tokens < 1) {
      // Les messages déjà en route continuent d'arriver pendant la fermeture
      if (socket.readyState === socket.OPEN) {
        console.log(`[${roomCode}] coupé : trop de messages`)
        socket.close(CLOSE_TOO_FAST, 'trop de messages')
      }
      return
    }
    tokens -= 1

    // Le jeu n'envoie que du texte (JSON) : le binaire est ignoré
    if (isBinary) return

    // Le serveur ne connaît rien du jeu : il relaie tel quel à tous les
    // autres membres de la room, jamais à l'expéditeur. .toString() est
    // important — sans lui, `data` (un Buffer) partirait en frame binaire,
    // et le navigateur des autres clients le recevrait en Blob plutôt qu'en
    // texte, faisant échouer leur JSON.parse silencieusement.
    const text = data.toString()
    sockets.forEach((other) => {
      if (other !== socket && other.readyState === other.OPEN) other.send(text)
    })
  })

  socket.on('close', () => {
    const left = (connectionsPerIp.get(ip) ?? 1) - 1
    if (left <= 0) connectionsPerIp.delete(ip)
    else connectionsPerIp.set(ip, left)

    sockets.delete(socket)
    console.log(`[${roomCode}] déconnexion (${sockets.size} présent(s))`)
    if (sockets.size === 0) rooms.delete(roomCode)
    else broadcastPresence(roomCode)
  })
})

// Battement de cœur : un socket qui n'a pas répondu au ping précédent est
// considéré comme mort et coupé net (terminate déclenche aussi 'close')
const heartbeat = setInterval(() => {
  wss.clients.forEach((socket) => {
    if (socket.isAlive === false) {
      socket.terminate()
      return
    }
    socket.isAlive = false
    socket.ping()
  })
}, HEARTBEAT_MS)
wss.on('close', () => clearInterval(heartbeat))

httpServer.listen(PORT, () => {
  console.log(`Serveur prêt sur le port ${PORT}`)
})
