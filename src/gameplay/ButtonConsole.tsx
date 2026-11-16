import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { registerInteractable } from '../interaction/interactionState'
import { getScriptedMoveElapsed, getControlOverride, playerPosition } from '../player/playerState'
import { offsetFrom } from '../player/scriptedPaths'
import { BUTTON_TOP, PRESS_FULL, PRESS_CLIP_DURATION, buttonPressAt, buildButtonPress, startButtonPress, type ButtonSpot } from './buttonPress'
import { setCollider, removeCollider } from '../scene/colliders'

// PUPITRE À BOUTON de la salle de test : un gros bouton sur le dessus d'un
// pupitre, à la hauteur où le doigt de l'animation appuie (voir
// buttonPress.ts). Le capuchon s'enfonce en suivant le doigt.

export type ButtonConsoleDef = ButtonSpot & { id: string }

const BUTTON_TRAVEL = 0.015
const PLATE_Y = 0.99
const PLATE_SIZE = 0.36
// Pied du pupitre, décalé vers l'arrière : le joueur se tient assez près
// pour que le doigt arrive au bouton sans que son cercle touche le pied
const STAND_SIZE = 0.2
const STAND_BACK = 0.12
const INTERACT_DISTANCE = 1.5

// Hauteur du centre du capuchon (repère du pupitre) selon l'enfoncement
export function buttonCapY(press: number) {
  return BUTTON_TOP - 0.02 - press * BUTTON_TRAVEL
}

const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#4a5560', metalness: 0.3, roughness: 0.6 })
const rimMaterial = new THREE.MeshStandardMaterial({ color: '#d9c21c', roughness: 0.5 })

export function ButtonConsoleModel({ def, press, lit }: { def: ButtonConsoleDef; press: () => number; lit: () => boolean }) {
  const capRef = useRef<THREE.Mesh>(null)
  const capMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c3271c', emissive: '#ff2a14', emissiveIntensity: 0 }), [])
  useEffect(() => () => capMaterial.dispose(), [capMaterial])
  useFrame(() => {
    if (capRef.current) capRef.current.position.y = buttonCapY(press())
    capMaterial.emissiveIntensity = lit() ? 1.4 : 0
  })
  const floor = def.floorY
  // Repère local : -Z = avant du joueur (vers le pupitre)
  return (
    <group position={[def.x, floor, def.z]} rotation={[0, def.yaw, 0]}>
      <mesh position={[0, PLATE_Y / 2, -STAND_BACK]} material={bodyMaterial}>
        <boxGeometry args={[STAND_SIZE, PLATE_Y, STAND_SIZE]} />
      </mesh>
      <mesh position={[0, PLATE_Y - 0.02, 0]} material={bodyMaterial}>
        <boxGeometry args={[PLATE_SIZE, 0.04, PLATE_SIZE]} />
      </mesh>
      <mesh position={[0, PLATE_Y + 0.005, 0]} material={rimMaterial}>
        <cylinderGeometry args={[0.065, 0.065, 0.01, 24]} />
      </mesh>
      <mesh ref={capRef} name="button-cap" position={[0, BUTTON_TOP - 0.02, 0]} material={capMaterial}>
        <cylinderGeometry args={[0.05, 0.052, 0.04, 24]} />
      </mesh>
    </group>
  )
}

export function ButtonConsole({ def, onPress }: { def: ButtonConsoleDef; onPress?: () => void }) {
  const press = useRef(0)
  const litUntil = useRef(0)
  const clock = useRef(0)
  // Appui en cours : instant (horloge locale) où le doigt a enfoncé le bouton
  const run = useRef<{ downAt: number | null } | null>(null)

  // Pied du pupitre : obstacle (bas, la caméra passe au-dessus)
  useEffect(() => {
    const c = offsetFrom(def.x, def.z, def.yaw, STAND_BACK, 0)
    const h = STAND_SIZE / 2
    setCollider(def.id, { minX: c.x - h, maxX: c.x + h, minZ: c.z - h, maxZ: c.z + h, topY: def.floorY + PLATE_Y })
    return () => removeCollider(def.id)
  }, [def])

  useFrame((_, delta) => {
    clock.current += delta
    const current = run.current
    if (!current) return
    if (current.downAt === null) {
      // Le doigt descend (fin du trajet scripté, qui s'arrête bouton enfoncé)
      const elapsed = getScriptedMoveElapsed()
      press.current = elapsed === null ? 0 : buttonPressAt(PRESS_FULL - Math.max(0, move.current - elapsed))
      return
    }
    // Puis il remonte, comme dans le clip
    const time = PRESS_FULL + clock.current - current.downAt
    press.current = buttonPressAt(time)
    if (time > PRESS_CLIP_DURATION || !getControlOverride()) {
      run.current = null
      press.current = 0
    }
  })
  // Durée du trajet scripté (il finit au moment où le doigt enfonce)
  const move = useRef(0)

  useEffect(() => {
    return registerInteractable({
      id: def.id,
      x: def.x,
      z: def.z,
      maxDistance: INTERACT_DISTANCE,
      label: 'Appuyer sur le bouton',
      onInteract: () => {
        const started = startButtonPress(def, () => {
          if (run.current) run.current.downAt = clock.current
          // Le bouton s'allume au moment où le doigt l'enfonce
          litUntil.current = clock.current + 1.5
          onPress?.()
        })
        if (!started) return
        run.current = { downAt: null }
        move.current = buildButtonPress(def, { x: playerPosition.x, z: playerPosition.z, feetY: def.floorY }, PRESS_FULL).duration
      },
    })
  }, [def, onPress])

  return <ButtonConsoleModel def={def} press={() => press.current} lit={() => clock.current < litUntil.current} />
}
