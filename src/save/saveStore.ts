import type { DetectedItem } from '../photo/objectDetection'
import type { EventPayload } from '../network/sharedEvents'
import type { SavedFlashlight } from '../flashlight/flashlightState'

// STOCKAGE DE LA SAUVEGARDE : une seule partie, dans la base du navigateur
// (IndexedDB, qui accepte les images), sur cet appareil uniquement. C'est le
// même stockage pour un onglet et pour une PWA installée.

export type SavedPhoto = { blob: Blob; width: number; height: number; takenAt: number; detected: DetectedItem[] }

export type SaveData = {
  version: 1
  savedAt: number
  // Code de la partie (téléphone)
  code: string
  player: { x: number; z: number; feetY: number; yaw: number }
  // État de toutes les énigmes, sous forme d'événements (voir saveGame)
  world: [name: string, payload: EventPayload][]
  zones: string[]
  flashlight: SavedFlashlight
  photos: SavedPhoto[]
  progress: Record<string, { instanceIds: string[]; photo: Blob | null }>
}

const DB_NAME = 'backrooms'
const STORE = 'save'
const KEY = 'current'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = action(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

// null : pas de sauvegarde (ou illisible, ou stockage interdit)
export async function readSave(): Promise<SaveData | null> {
  try {
    const data = (await withStore('readonly', (store) => store.get(KEY))) as SaveData | undefined
    return data?.version === 1 ? data : null
  } catch {
    return null
  }
}

export async function writeSave(data: SaveData) {
  await withStore('readwrite', (store) => store.put(data, KEY))
}
