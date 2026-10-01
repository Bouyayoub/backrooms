import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'

import { ROOM_WIDTH, ROOM_DEPTH } from './dimensions'
import { SECRET_WALL_Z } from '../gameplay/secretWallConfig'
import { playerPosition } from '../player/playerState'

export type LightPanelState = 'on-steady' | 'on-flicker' | 'off'

type CeilingLightPanelProps = {
  position: [number, number, number]
  size: [number, number]
  state: LightPanelState
}

const BASE_INTENSITY = 4.5

// Au-delà de cette distance (portée de 7.5 + marge), la lumière n'éclaire
// plus rien de visible — mais une pointLight active coûte cher au rendu
// même sans rien éclairer : chaque lumière de la scène est évaluée dans le
// shader de chaque surface éclairée, où qu'elle soit. Avec la carte qui
// s'agrandit, laisser toutes les dalles allumées en permanence ferait vite
// grimper ce nombre. On désactive donc (visible = false, pas juste
// intensité à 0) celles trop loin du joueur, ce qui les retire vraiment
// du calcul plutôt que de les garder inactives mais comptées.
const CULL_DISTANCE = 14

export function CeilingLightPanel({ position, size, state }: CeilingLightPanelProps) {
  const lightRef = useRef<PointLight>(null)
  const lit = state !== 'off'

  useFrame((frameState) => {
    if (!lightRef.current) return

    const dx = position[0] - playerPosition.x
    const dz = position[2] - playerPosition.z
    if (dx * dx + dz * dz > CULL_DISTANCE * CULL_DISTANCE) {
      lightRef.current.visible = false
      return
    }
    lightRef.current.visible = true

    if (state !== 'on-flicker') return
    const hum = 0.95 + Math.sin(frameState.clock.elapsedTime * 40) * 0.02
    const dropout = Math.random() > 0.97 ? Math.random() * 0.3 : 1
    lightRef.current.intensity = BASE_INTENSITY * hum * dropout
  })

  // Si la dalle est collée à un mur (latéral ou de face), on décale
  // la source de lumière vers l'intérieur de la pièce pour éviter de brûler le mur
  const halfWidth = ROOM_WIDTH / 2
  const halfDepth = ROOM_DEPTH / 2

  const lightOffsetX =
    position[0] < -halfWidth + 0.8 ? 0.35 : position[0] > halfWidth - 0.8 ? -0.35 : 0

  let lightOffsetZ = 0
  if (position[2] < -halfDepth + 0.8) {
    // Mur extérieur du fond (-Z)
    lightOffsetZ = 0.35
  } else if (position[2] > halfDepth - 0.8) {
    // Mur extérieur arrière (+Z)
    lightOffsetZ = -0.35
  } else if (position[2] > SECRET_WALL_Z - 0.8 && position[2] < SECRET_WALL_Z) {
    // Mur séparateur (côté salle profonde)
    lightOffsetZ = -0.35
  } else if (position[2] >= SECRET_WALL_Z && position[2] < SECRET_WALL_Z + 0.8) {
    // Mur séparateur (côté salle spawn)
    lightOffsetZ = 0.35
  }

  return (
    <group position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={size} />
        <meshStandardMaterial
          color={lit ? '#ded4af' : '#3a3626'}
          emissive={lit ? '#c4af6e' : '#000000'}
          emissiveIntensity={lit ? 1.0 : 0}
          roughness={0.6}
        />
      </mesh>
      {lit && (
        // Légèrement abaissée sous la dalle : au ras du plafond, l'angle
        // rasant fait que la lumière diffuse (N·L) n'éclaire presque plus
        // les dalles voisines, malgré la proximité.
        <pointLight
          ref={lightRef}
          position={[lightOffsetX, -0.2, lightOffsetZ]}
          color="#d9b875"
          intensity={BASE_INTENSITY}
          distance={7.5}
          decay={2.0}
        />
      )}
    </group>
  )
}
