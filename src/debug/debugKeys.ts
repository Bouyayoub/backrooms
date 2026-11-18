import { useEffect } from 'react'
import type { ZoneId } from '../scene/zoneConfig'

// RACCOURCIS DE DEBUG (dev uniquement) : toujours les deux mêmes touches,
// qui agissent sur l'épreuve de la salle où l'on se trouve :
//
//   DEBUG_KEY_A (Digit1 : « & » en AZERTY, « 1 » en QWERTY) : action
//     principale de la salle — en général jouer le côté A d'une énigme à
//     deux, un fantôme faisant la part de l'autre joueur ;
//   DEBUG_KEY_B (Digit2 : « é » / « 2 ») : action secondaire — en général
//     jouer le côté B.
//
// On teste event.code (position physique) et pas event.key : la touche
// reste au même endroit quelle que soit la disposition du clavier.
//
// Chaque épreuve déclare ses actions depuis son propre fichier avec
// registerRoomDebug (les zones où elles marchent, la touche, ce qu'elles
// font) ; la liste s'affiche dans la console (F12) au lancement, et chaque
// appui y dit ce qu'il a fait.
export const DEBUG_KEY_A = 'Digit1'
export const DEBUG_KEY_B = 'Digit2'
export type DebugSlot = 'A' | 'B'

type RoomDebug = { zones: ZoneId[]; slot: DebugSlot; description: string; action: () => void }

const roomDebugs: RoomDebug[] = []

export function registerRoomDebug(zones: ZoneId[], slot: DebugSlot, description: string, action: () => void) {
  if (!import.meta.env.DEV) return
  roomDebugs.push({ zones, slot, description, action })
}

// Action de la touche dans la zone donnée (exportée pour les tests)
export function findRoomDebug(zone: ZoneId | null, slot: DebugSlot) {
  if (!zone) return null
  return roomDebugs.find((debug) => debug.slot === slot && debug.zones.includes(zone)) ?? null
}

// `zoneAt` : la zone où se trouve le joueur (passée par l'appelant :
// zoneConfig dépend des énigmes, qui dépendent de ce fichier)
export function useDebugKeys(zoneAt: () => ZoneId | null) {
  useEffect(() => {
    if (!import.meta.env.DEV) return

    console.table(
      roomDebugs.map(({ zones, slot, description }) => ({
        touche: slot === 'A' ? `${DEBUG_KEY_A} (& / 1)` : `${DEBUG_KEY_B} (é / 2)`,
        salles: zones.join(', '),
        action: description,
      })),
    )

    const onKeyDown = (e: KeyboardEvent) => {
      // Pas de déclenchement en tapant dans un champ (code du téléphone...)
      // ni en répétition quand la touche reste enfoncée.
      if (e.repeat || e.target instanceof HTMLInputElement) return
      const slot: DebugSlot | null = e.code === DEBUG_KEY_A ? 'A' : e.code === DEBUG_KEY_B ? 'B' : null
      if (!slot) return
      const zone = zoneAt()
      const debug = findRoomDebug(zone, slot)
      if (!debug) {
        console.log(`[debug] touche ${slot} : rien à faire ici (zone ${zone ?? 'aucune'})`)
        return
      }
      console.log(`[debug] touche ${slot} : ${debug.description}`)
      debug.action()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [zoneAt])
}
