import { zoneAtPoint, type ZoneId } from '../scene/zoneConfig'

// ZONES NOIRES du niveau -2 (le couloir d'entrée et le labyrinthe) : la lampe torche s'y allume d'elle-même (FlashlightRig) et la
// caméra y passe en première personne (PlayerController), pour que le
// personnage ne cache pas le faisceau.
export const DARK_ZONES: ZoneId[] = ['minus2-corridor', 'minus2-maze']

export function isDarkZoneAt(x: number, z: number) {
  const zone = zoneAtPoint(x, z)
  return zone !== null && DARK_ZONES.includes(zone)
}
