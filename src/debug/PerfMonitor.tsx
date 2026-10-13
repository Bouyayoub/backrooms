import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { playerPosition } from '../player/playerState'
import { ZONES } from '../scene/zoneConfig'
import { getColliderCounts } from '../scene/colliders'

// Chrome uniquement (non standard) : permet de voir si le tas JS grossit
// sans arrêt (fuite mémoire → pauses de ramasse-miettes de plus en plus
// longues) plutôt que de rester stable.
type PerformanceMemory = { usedJSHeapSize: number }
function getUsedHeapMB(): number | null {
  const memory = (performance as Performance & { memory?: PerformanceMemory }).memory
  return memory ? Math.round(memory.usedJSHeapSize / 1_048_576) : null
}

// Fenêtre de calcul de la moyenne/min de FPS, et seuil au-delà duquel une
// frame isolée est considérée comme un freeze perceptible (~8 fps pendant
// une seule frame).
const LOG_INTERVAL_MS = 1000
const FREEZE_FRAME_MS = 120

function currentZoneLabel(z: number): string {
  const zone = ZONES.find((zone) => z >= zone.bounds.minZ && z <= zone.bounds.maxZ)
  return zone?.id ?? 'hors-zone'
}

// TEMPORAIRE, dev uniquement : journalise en continu les FPS et les
// compteurs du renderer (draw calls, triangles, textures...) dans la
// console, plus une alerte dédiée à chaque frame anormalement longue — pour
// repérer si un freeze est un pic isolé (compilation de shader, chargement
// d'une texture/d'un modèle) ou une dégradation continue, et le corréler à
// la zone dans laquelle on se trouve au même moment.
export function PerfMonitor() {
  const { gl } = useThree()
  const frameTimes = useRef<number[]>([])
  const windowStart = useRef(performance.now())

  useFrame((_, delta) => {
    const ms = delta * 1000
    frameTimes.current.push(ms)

    if (ms > FREEZE_FRAME_MS) {
      const counts = getColliderCounts()
      // console.log plutôt que console.warn : ce dernier affiche une trace
      // d'appel async complète dans Chrome, qui noie le message utile une
      // fois copiée-collée (des centaines de lignes "requestAnimationFrame").
      console.log(
        `[perf][FREEZE] frame de ${ms.toFixed(0)}ms — zone=${currentZoneLabel(playerPosition.z)} ` +
          `drawCalls=${gl.info.render.calls} triangles=${gl.info.render.triangles} ` +
          `geometries=${gl.info.memory.geometries} textures=${gl.info.memory.textures} ` +
          `programs=${gl.info.programs?.length ?? '?'} heapMB=${getUsedHeapMB() ?? '?'} ` +
          `colliders=${counts.colliders}/${counts.overheadColliders}`,
      )
    }

    const now = performance.now()
    if (now - windowStart.current >= LOG_INTERVAL_MS) {
      const times = frameTimes.current
      const avgMs = times.reduce((a, b) => a + b, 0) / times.length
      const maxMs = Math.max(...times)
      const counts = getColliderCounts()
      console.log(
        `[perf] fps≈${(1000 / avgMs).toFixed(0)} (pire frame=${maxMs.toFixed(0)}ms) ` +
          `zone=${currentZoneLabel(playerPosition.z)} drawCalls=${gl.info.render.calls} ` +
          `triangles=${gl.info.render.triangles} geometries=${gl.info.memory.geometries} ` +
          `textures=${gl.info.memory.textures} programs=${gl.info.programs?.length ?? '?'} ` +
          `heapMB=${getUsedHeapMB() ?? '?'} colliders=${counts.colliders}/${counts.overheadColliders}`,
      )
      frameTimes.current = []
      windowStart.current = now
    }
  })

  return null
}
