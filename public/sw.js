// SERVICE WORKER : garde le CODE du jeu sur l'appareil (page, JS, CSS,
// images du menu, icônes), pour que l'application installée démarre même
// sans réseau ou avec un réseau lent.
//
// Il ne touche PAS aux gros fichiers (/audio, /models, /textures) : ceux-là
// ont déjà leur propre mémoire locale, gérée par src/loading/assetLoader.ts
// (cache « backrooms-assets-vN »). Les garder ici aussi les stockerait deux fois.
// Il ne voit pas non plus le multijoueur (les WebSocket ne passent pas par lui).

// À changer seulement si ce fichier lui-même change de logique
const SHELL_CACHE = 'backrooms-shell-v1'

// Installation : on met de côté la page d'accueil et les fichiers qu'elle
// charge (lus dans son HTML : /assets/index-XXXX.js, .css...)
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      const response = await fetch('/', { cache: 'no-store' })
      const html = await response.clone().text()
      await cache.put('/', response)
      await cache.addAll(['/manifest.webmanifest', '/images/menu.webp', ...referencedAssets(html)])
      self.skipWaiting()
    })(),
  )
})

// Activation : ménage des anciennes versions de CE cache (jamais celui des
// assets du jeu), puis prise en main des pages déjà ouvertes
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names.filter((name) => name.startsWith('backrooms-shell-') && name !== SHELL_CACHE).map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // La page elle-même : RÉSEAU D'ABORD, pour récupérer tout de suite une
  // nouvelle version du jeu après une mise en ligne. Copie gardée en
  // secours si le réseau ne répond pas.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage())
    return
  }

  // Code et images du menu : leur nom contient une empreinte (index-CBNPRfkZ.js)
  // qui change à chaque version, donc une copie gardée n'est jamais périmée :
  // CACHE D'ABORD
  if (/^\/(assets|images|icons)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest') {
    event.respondWith(cacheFirst(request))
  }
  // Tout le reste (/audio, /models, /textures...) : comportement normal
})

async function networkFirstPage() {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const response = await fetch('/', { cache: 'no-store' })
    if (response.ok) {
      const html = await response.clone().text()
      await cache.put('/', response.clone())
      pruneOldAssets(cache, html)
    }
    return response
  } catch {
    return (await cache.match('/')) ?? Response.error()
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL_CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) cache.put(request, response.clone())
  return response
}

// Fichiers /assets/... cités par une page HTML
function referencedAssets(html) {
  return [...new Set(html.match(/\/assets\/[^"']+/g) ?? [])]
}

// Après une mise en ligne, les fichiers de l'ancienne version ne servent
// plus : on supprime ceux que la nouvelle page ne cite pas (les morceaux
// chargés à la demande, absents du HTML, seront simplement retéléchargés)
async function pruneOldAssets(cache, html) {
  const current = new Set(referencedAssets(html))
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname
    if (path.startsWith('/assets/') && !current.has(path)) await cache.delete(request)
  }
}
