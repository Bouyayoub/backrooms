import * as THREE from 'three'
import { ASSET_PATHS, ASSET_CACHE_VERSION } from './assetManifest'
import { setDownloadProgress } from './loadingState'
import { publicUrl } from './publicUrl'

// Mémoire locale : le "Cache Storage" du navigateur, prévu exactement pour
// stocker des réponses HTTP (fichiers entiers) sur l'appareil du joueur. Il
// persiste d'une visite à l'autre — au deuxième lancement, rien n'est
// retéléchargé. Le numéro de version dans le nom permet de jeter d'un coup
// tout l'ancien contenu quand les fichiers changent (voir assetManifest).
const CACHE_PREFIX = 'backrooms-assets-'
const CACHE_NAME = `${CACHE_PREFIX}v${ASSET_CACHE_VERSION}`

// Désactivé en développement : on remplace souvent des textures/sons dans
// public/ pendant qu'on code, et une vieille copie en cache masquerait le
// changement. Pour tester le cache : `npm run build` puis `npm run preview`.
// `caches` n'existe pas non plus hors HTTPS (sauf localhost).
const CACHE_ENABLED = !import.meta.env.DEV && typeof caches !== 'undefined'

// Taille supposée d'un fichier tant que le serveur ne l'a pas annoncée
// (en-tête Content-Length absent) — juste pour que la barre avance de façon
// à peu près régulière, la vraie taille la remplace à la fin du fichier.
const UNKNOWN_SIZE_ESTIMATE = 200_000

// Chemin d'origine (ex: '/textures/wall/wall_color.jpg') -> URL "blob:"
// pointant vers le fichier déjà en mémoire vive.
const blobUrls = new Map<string, string>()

// Tous les chargeurs de Three.js (TextureLoader, GLTFLoader... donc aussi
// useTexture/useGLTF de drei) passent chaque URL par ce gestionnaire avant
// de lancer la requête. On la remplace par la copie déjà téléchargée : les
// composants gardent leurs chemins habituels et n'ont pas besoin de savoir
// que l'écran de chargement existe.
// Un fichier absent de la liste part sur le réseau, à sa vraie adresse
// (publicUrl : sous-dossier sur itch.io).
THREE.DefaultLoadingManager.setURLModifier((url) => blobUrls.get(url) ?? publicUrl(url))

// Même chose pour les sons (new Audio(...)), qui ne passent pas par Three.js.
export function resolveAssetUrl(path: string) {
  return blobUrls.get(path) ?? publicUrl(path)
}

type FileProgress = { loaded: number; total: number }

async function openCache() {
  if (!CACHE_ENABLED) return null
  try {
    // Ménage : supprime les caches des versions précédentes du jeu.
    const names = await caches.keys()
    await Promise.all(
      names
        .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map((name) => caches.delete(name)),
    )
    return await caches.open(CACHE_NAME)
  } catch {
    // Navigation privée, stockage plein ou refusé... : on fait sans cache.
    return null
  }
}

// Récupère un fichier, depuis la mémoire locale si possible, sinon depuis le
// réseau en lisant la réponse morceau par morceau pour suivre la progression
// octet par octet (un simple `await response.blob()` ne donnerait aucune
// nouvelle avant la fin du fichier, la barre resterait bloquée sur les 6 Mo
// du personnage).
async function fetchAsset(
  path: string,
  cache: Cache | null,
  progress: FileProgress,
  onChunk: (fromNetwork: boolean) => void,
): Promise<Blob> {
  const url = publicUrl(path)
  const cached = cache ? await cache.match(url) : undefined
  if (cached) {
    const blob = await cached.blob()
    progress.loaded = progress.total = blob.size
    onChunk(false)
    return blob
  }

  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)

  const announced = Number(response.headers.get('Content-Length'))
  if (announced > 0) progress.total = announced
  const contentType = response.headers.get('Content-Type') ?? ''

  const chunks: Uint8Array<ArrayBuffer>[] = []
  if (response.body) {
    const reader = response.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      progress.loaded += value.byteLength
      // Un fichier compressé par le serveur peut dépasser la taille annoncée
      // (qui est alors celle de la version compressée).
      progress.total = Math.max(progress.total, progress.loaded)
      onChunk(true)
    }
  }
  const blob = new Blob(chunks, { type: contentType })
  progress.loaded = progress.total = blob.size
  onChunk(true)

  if (cache) {
    try {
      await cache.put(url, new Response(blob, { headers: { 'Content-Type': contentType } }))
    } catch {
      // Pas grave : ce sera retéléchargé à la prochaine visite.
    }
  }
  return blob
}

let loadingPromise: Promise<void> | null = null

// Lance (une seule fois, même si appelée plusieurs fois — le StrictMode de
// React exécute les effets deux fois en développement) le téléchargement de
// tous les fichiers de la liste, en parallèle.
export function loadAllAssets(): Promise<void> {
  loadingPromise ??= runLoading()
  return loadingPromise
}

async function runLoading() {
  const cache = await openCache()
  const files: FileProgress[] = ASSET_PATHS.map(() => ({ loaded: 0, total: UNKNOWN_SIZE_ESTIMATE }))
  let usedNetwork = false

  // Regroupe les mises à jour de la barre : un fichier arrive en dizaines de
  // morceaux, inutile de redessiner l'écran plus d'une fois par image.
  let refreshScheduled = false
  const reportProgress = (fromNetwork: boolean) => {
    if (fromNetwork) usedNetwork = true
    if (refreshScheduled) return
    refreshScheduled = true
    requestAnimationFrame(() => {
      refreshScheduled = false
      const loaded = files.reduce((sum, file) => sum + file.loaded, 0)
      const total = files.reduce((sum, file) => sum + file.total, 0)
      setDownloadProgress(loaded, total, !usedNetwork)
    })
  }

  await Promise.all(
    ASSET_PATHS.map(async (path, i) => {
      try {
        const blob = await fetchAsset(path, cache, files[i], reportProgress)
        blobUrls.set(path, URL.createObjectURL(blob))
      } catch (error) {
        // Un fichier manquant ne doit pas bloquer tout le jeu : il sera
        // redemandé normalement par son composant, qui sait déjà gérer
        // l'échec (ModelBoundary pour les modèles, son muet pour l'audio).
        console.warn(`[chargement] impossible de récupérer ${path}`, error)
        files[i].loaded = files[i].total
        reportProgress(false)
      }
    }),
  )

  // Dernière mise à jour garantie à 100 %, même si la dernière image
  // planifiée par reportProgress n'a pas encore eu lieu.
  const total = files.reduce((sum, file) => sum + file.total, 0)
  setDownloadProgress(total, total, !usedNetwork)
}
