// Le serveur multijoueur déployé sur Render (voir server/index.js)
const ONLINE_SERVER = 'wss://backrooms-m7dg.onrender.com'

// Développement : ?server=local → le serveur lancé sur la machine
// (npm run server:dev), pour tester à deux sans passer par Render
const local = import.meta.env.DEV && new URLSearchParams(window.location.search).get('server') === 'local'
export const SERVER_URL = local ? 'ws://localhost:1999' : ONLINE_SERVER
