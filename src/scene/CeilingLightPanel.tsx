import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'

import { ROOM_WIDTH, ROOM_DEPTH } from './dimensions'

export type LightPanelState = 'on-steady' | 'on-flicker' | 'off'

type CeilingLightPanelProps = {
  position: [number, number, number]
  size: [number, number]
  state: LightPanelState
}

const BASE_INTENSITY = 4.5

export function CeilingLightPanel({ position, size, state }: CeilingLightPanelProps) {
  const lightRef = useRef<PointLight>(null)
  const lit = state !== 'off'

  useFrame((frameState) => {
    if (state !== 'on-flicker' || !lightRef.current) return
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
  } else if (position[2] > -0.8 && position[2] < 0) {
    // Mur séparateur (côté deuxième salle, Z = 0)
    lightOffsetZ = -0.35
  } else if (position[2] >= 0 && position[2] < 0.8) {
    // Mur séparateur (côté salle spawn, Z = 0)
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
