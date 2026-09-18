import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'

export type LightPanelState = 'on-steady' | 'on-flicker' | 'off'

type CeilingLightPanelProps = {
  position: [number, number, number]
  size: [number, number]
  state: LightPanelState
}

const BASE_INTENSITY = 6

export function CeilingLightPanel({ position, size, state }: CeilingLightPanelProps) {
  const lightRef = useRef<PointLight>(null)
  const lit = state !== 'off'

  useFrame((frameState) => {
    if (state !== 'on-flicker' || !lightRef.current) return
    const hum = 0.95 + Math.sin(frameState.clock.elapsedTime * 40) * 0.02
    const dropout = Math.random() > 0.97 ? Math.random() * 0.3 : 1
    lightRef.current.intensity = BASE_INTENSITY * hum * dropout
  })

  return (
    <group position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={size} />
        <meshStandardMaterial
          color={lit ? '#fff7d6' : '#3a3626'}
          emissive={lit ? '#fff2b0' : '#000000'}
          emissiveIntensity={lit ? 2 : 0}
          toneMapped={false}
        />
      </mesh>
      {lit && (
        // Légèrement abaissée sous la dalle : au ras du plafond, l'angle
        // rasant fait que la lumière diffuse (N·L) n'éclaire presque plus
        // les dalles voisines, malgré la proximité.
        <pointLight
          ref={lightRef}
          position={[0, -0.2, 0]}
          color="#ffdd88"
          intensity={BASE_INTENSITY}
          distance={7}
          decay={2}
        />
      )}
    </group>
  )
}
