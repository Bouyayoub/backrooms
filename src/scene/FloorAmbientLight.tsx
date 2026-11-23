import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { playerPosition } from '../player/playerState'
import { isOnMinus2 } from './zoneConfig'
import { isDarkZoneAt } from '../flashlight/darkZones'

// Lumière d'ambiance de toute la scène (elle éclaire un peu tout, partout,
// pour que rien ne soit jamais d'un noir total). Au niveau -2 elle baisse
// (salle de béton sombre) et tombe presque à zéro dans les zones noires :
// seule la lampe torche y éclaire. Seule son intensité change (aucune
// recompilation) ; la transition est douce en passant le seuil.
const NORMAL_INTENSITY = 0.19
const MINUS2_INTENSITY = 0.1
const DARK_INTENSITY = 0.02
const FADE_SPEED = 4

export function FloorAmbientLight() {
  const ref = useRef<THREE.AmbientLight>(null)
  useFrame((_, delta) => {
    const light = ref.current
    if (!light) return
    const { x, z } = playerPosition
    const target = !isOnMinus2(x) ? NORMAL_INTENSITY : isDarkZoneAt(x, z) ? DARK_INTENSITY : MINUS2_INTENSITY
    // Changement d'étage (fondu au noir) : immédiat ; seuil du couloir : doux
    light.intensity = isOnMinus2(x) ? THREE.MathUtils.damp(light.intensity, target, FADE_SPEED, delta) : target
  })
  return <ambientLight ref={ref} intensity={NORMAL_INTENSITY} color="#5e5028" />
}
