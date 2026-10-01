import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { PointLight } from 'three'

import { ROOM_WIDTH } from './dimensions'
import { playerPosition } from '../player/playerState'

export type LightPanelState = 'on-steady' | 'on-flicker' | 'off'

type CeilingLightPanelProps = {
  position: [number, number, number]
  size: [number, number]
  state: LightPanelState
  // Bornes de la zone à laquelle appartient cette dalle — qu'elles soient un
  // vrai mur capé ou une frontière partagée avec une autre zone (ex: le mur
  // secret), la lumière doit s'écarter pareil dans les deux cas.
  zoneMinZ: number
  zoneMaxZ: number
}

// Réglée un peu en dessous de l'ancienne valeur (4.5) pour la nouvelle
// texture de plafond (gris très clair, bien plus réfléchissante que
// l'ancienne couleur sombre), qui sature plus vite à intensité égale.
const BASE_INTENSITY = 3.2

// Portée de chaque lumière : doit rester assez grande pour atteindre le sol
// (le plafond est à ~3 unités au-dessus), donc pas aussi courte qu'un essai
// précédent (1.6) qui coupait complètement l'éclairage de la pièce. Un léger
// fondu entre cadres voisins au plafond est normal et attendu — ce qui
// donnait l'impression d'un plafond entièrement blanc venait en réalité
// d'un bug de caméra (voir PlayerController), pas de ce réglage.
const LIGHT_DISTANCE = 6

// Au-delà de cette distance, la lumière n'éclaire plus rien de visible —
// mais une pointLight active coûte cher au rendu même sans rien éclairer :
// chaque lumière de la scène est évaluée dans le shader de chaque surface
// éclairée, où qu'elle soit. On désactive donc (visible = false, pas juste
// intensité à 0) celles trop loin du joueur, ce qui les retire vraiment
// du calcul plutôt que de les garder inactives mais comptées.
const CULL_DISTANCE = 10

export function CeilingLightPanel({ position, size, state, zoneMinZ, zoneMaxZ }: CeilingLightPanelProps) {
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

  const lightOffsetX =
    position[0] < -halfWidth + 0.8 ? 0.35 : position[0] > halfWidth - 0.8 ? -0.35 : 0

  // Même règle en Z, mais relative aux bornes de la zone plutôt qu'à des
  // constantes globales — vrai mur capé ou frontière partagée avec une
  // autre zone (ex: le mur secret), peu importe : on s'écarte pareil.
  let lightOffsetZ = 0
  if (position[2] < zoneMinZ + 0.8) {
    lightOffsetZ = 0.35
  } else if (position[2] > zoneMaxZ - 0.8) {
    lightOffsetZ = -0.35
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
          // Décalage plus fort que celui du plan de plafond (voir
          // CeilingGrid) : les deux utilisaient la même valeur, donc
          // restaient coplanaires l'un par rapport à l'autre et continuaient
          // à scintiller entre eux (d'où le tremblement).
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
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
          distance={LIGHT_DISTANCE}
          decay={2.0}
        />
      )}
    </group>
  )
}
