import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

// Render (et la plupart des hébergeurs) fournissent le port via cette
// variable d'environnement ; 1999 est juste pour tester en local.
const PORT = process.env.PORT || 1999

// Une "room" = une partie, identifiée par le code que le joueur A obtient au
// téléphone dans le jeu, et que le joueur B saisit pour le rejoindre. On
// garde un Set de connexions par code de room.
const rooms = new Map()

// Un petit serveur HTTP classique, sur lequel les WebSocket viennent se
// greffer. Répondre sur GET / sert aussi de vérification de bonne santé
// pour l'hébergeur (Render y envoie une requête pour savoir si ça tourne).
const httpServer = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('Serveur coop Backrooms : en ligne\n')
})

const wss = new WebSocketServer({ server: httpServer })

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
  const roomCode = roomCodeFromUrl(request.url)
  if (!roomCode) {
    socket.close(1008, 'code de room manquant')
    return
  }

  if (!rooms.has(roomCode)) rooms.set(roomCode, new Set())
  const sockets = rooms.get(roomCode)
  sockets.add(socket)
  console.log(`[${roomCode}] connexion (${sockets.size} présent(s))`)
  broadcastPresence(roomCode)

  socket.on('message', (data) => {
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
    sockets.delete(socket)
    console.log(`[${roomCode}] déconnexion (${sockets.size} présent(s))`)
    if (sockets.size === 0) rooms.delete(roomCode)
    else broadcastPresence(roomCode)
  })
})

httpServer.listen(PORT, () => {
  console.log(`Serveur prêt sur le port ${PORT}`)
})
