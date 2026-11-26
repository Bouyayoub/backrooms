import { captureWorld, hasJoinedOther } from '../network/connection'
import { restoreWorld } from '../network/sharedEvents'
import { getGameCode, restoreGameCode } from '../network/roomCode'
import { getPhotos, restorePhotos } from '../photo/photoStore'
import { getProgress, restoreProgress } from '../board/objectiveProgress'
import { getFlashlightSave, restoreFlashlight } from '../flashlight/flashlightState'
import { getUnlockedZones, restoreUnlockedZones } from '../scene/zoneState'
import { requestTeleport } from '../player/playerState'
import { setLook } from '../input/lookInput'
import { setSoundMuted } from '../audio/masterVolume'
import { TRAILER_MODE } from '../trailer/trailerMode'
import { getSafeSpot } from './safeSpot'
import { DEV_MODE } from '../debug/devFlag'
import { writeSave, type SaveData, type SavedPhoto } from './saveStore'

// SAUVEGARDE DE LA PARTIE : la sienne, jamais celle de l'hôte qu'on a
// rejoint.
//
// L'état des énigmes est déjà connu sous une forme transportable : ce sont
// les événements que l'hôte envoie à un joueur qui rejoint (onPeerJoined).
// Sauvegarder, c'est noter ces événements ; reprendre, c'est les rejouer.
// Une nouvelle énigme qui gère l'arrivée d'un joueur est donc sauvegardée
// en ajoutant le nom de son événement ci-dessous.

// Les états durables. Les autres événements (bouton tenu, créature...) ne
// valent que sur l'instant.
const WORLD_EVENTS = new Set([
  'sync-passage-open',
  'vent-door-open',
  'lights-out-state',
  'circuit-state',
  'mirror-round',
  'elevator-code',
  'elevator-state',
  'a2-grate-open',
  'a2-level',
  'a3-solved',
  'b2-fuse',
  'b3-state',
  'f-propeller-off',
  'f-level',
  'maze-seed',
  'maze-battery-taken',
  'objects-seed',
])

// Pas de sauvegarde pendant un départ de debug, un tournage ou le mode dev :
// elle écraserait la vraie partie. (?start=...&save pour la tester quand même.)
const params = new URLSearchParams(window.location.search)
const SAVE_ENABLED = !TRAILER_MODE && !DEV_MODE && !(import.meta.env.DEV && params.has('start') && !params.has('save'))

export function canSave() {
  return SAVE_ENABLED && !hasJoinedOther() && getSafeSpot() !== null
}

async function toBlob(url: string) {
  return (await fetch(url)).blob()
}

let writing: Promise<boolean> | null = null

// Renvoie false si la partie n'est pas à soi, ou si l'écriture a échoué
export function saveGame(): Promise<boolean> {
  writing ??= save().finally(() => {
    writing = null
  })
  return writing
}

async function save() {
  const player = getSafeSpot()
  if (!canSave() || !player) return false
  try {
    const world = captureWorld().filter(
      // Un fusible porté ne l'est plus après la reprise : il retourne dans
      // le flotteur
      ([name, payload]) => WORLD_EVENTS.has(name) && !(name === 'b2-fuse' && payload.fuse !== 'placed'),
    )
    const photos: SavedPhoto[] = await Promise.all(
      getPhotos().map(async ({ url, width, height, takenAt, detected }) => ({ blob: await toBlob(url), width, height, takenAt, detected })),
    )
    const progress: SaveData['progress'] = {}
    for (const [id, entry] of Object.entries(getProgress())) {
      progress[id] = { instanceIds: entry.instanceIds, photo: entry.photoUrl ? await toBlob(entry.photoUrl) : null }
    }
    await writeSave({
      version: 1,
      savedAt: Date.now(),
      code: getGameCode(),
      player: { ...player },
      world,
      zones: getUnlockedZones(),
      flashlight: getFlashlightSave(),
      photos,
      progress,
    })
    return true
  } catch (error) {
    console.warn('[sauvegarde] échec', error)
    return false
  }
}

// Remet une sauvegarde en place, avant d'entrer dans la partie
const MUTE_MS = 1500
export function restoreGame(data: SaveData) {
  setSoundMuted(true)
  window.setTimeout(() => setSoundMuted(false), MUTE_MS)
  restoreGameCode(data.code)
  restoreUnlockedZones(data.zones)
  restoreWorld(data.world)
  restoreFlashlight(data.flashlight)
  restorePhotos(data.photos.map(({ blob, ...photo }) => ({ ...photo, url: URL.createObjectURL(blob) })))
  const progress: Parameters<typeof restoreProgress>[0] = {}
  for (const [id, entry] of Object.entries(data.progress)) {
    progress[id] = { instanceIds: entry.instanceIds, photoUrl: entry.photo ? URL.createObjectURL(entry.photo) : null }
  }
  restoreProgress(progress)
  requestTeleport(data.player.x, data.player.z, data.player.feetY)
  setLook(data.player.yaw, 0)
}
