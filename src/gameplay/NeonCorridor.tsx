import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { registerLightSources, type LightSource } from '../scene/lightPanelRegistry'
import { PanelInstances } from '../scene/CeilingGrid'
import { registerInteractable } from '../interaction/interactionState'
import { getLookState } from '../input/lookInput'
import { playerPosition } from '../player/playerState'
import { registerDebugKey } from '../debug/debugKeys'
import { isPlayerDead, triggerDeath } from '../death/deathState'
import { JUMPSCARE_MONSTER_DISTANCE, REVEAL_LIGHT_POWER } from '../death/jumpscareConfig'
import {
  playNeonFlicker,
  playNeonOff,
  playNeonOn,
  setHeartbeat,
  setNeonHum,
} from '../audio/soundManager'
import {
  getGhostNeonButton,
  getNeonState,
  isNeonButtonHeld,
  setGhostNeonButton,
  setLocalNeonButtonHeld,
  setNeonReveal,
  isNeonRevealed,
  updateNeons,
  type NeonButtonId,
  type NeonState,
} from './neonState'
import {
  NEON_BUTTONS,
  NEON_BUTTON_INTERACT_DISTANCE,
  NEON_BUTTON_Y,
  NEON_CORRIDOR,
  NEON_CORRIDOR_Z,
  NEON_COUNT,
  DARKNESS_GRACE,
  neonCenterX,
  neonIndexAt,
} from './neonConfig'

const CEILING_Y = ROOM_HEIGHT / 2
const LIGHT_SOURCE_DROP = 0.2

// Néon en tube : la dalle carrée du plafond, étirée dans l'axe du couloir
// (le plan de la dalle est couché : son "y" local est l'axe Z du monde).
const TUBE_SCALE = new THREE.Vector3(1.6, 0.25, 1)

// Distance (m) au-delà de laquelle on n'entend plus les néons
const NEON_HEARING_DISTANCE = 14

// Grésillement : la dalle et sa lumière clignotent au hasard
function warningPower() {
  return Math.random() > 0.45 ? 1 : 0.1
}

function volumeAt(x: number, z: number) {
  const distance = Math.hypot(x - playerPosition.x, z - playerPosition.z)
  return Math.max(0, 1 - distance / NEON_HEARING_DISTANCE)
}

// --- Néons ------------------------------------------------------------------

// Une source de lumière par néon, déclarée au pool comme les dalles des
// plafonds ; on pilote ensuite leur "alimentation" (power) chaque frame. Le
// couloir ne bouge pas : créées une fois pour toutes.
const NEON_PANEL_POSITIONS: THREE.Vector3[] = []
const NEON_SOURCES: LightSource[] = []
for (let i = 0; i < NEON_COUNT; i++) {
  const x = neonCenterX(i)
  NEON_PANEL_POSITIONS.push(new THREE.Vector3(x, CEILING_Y, NEON_CORRIDOR_Z))
  NEON_SOURCES.push({
    position: new THREE.Vector3(x, CEILING_Y - LIGHT_SOURCE_DROP, NEON_CORRIDOR_Z),
    flicker: false,
    glow: 0,
    power: 0,
  })
}

function Neons() {
  useEffect(() => registerLightSources(NEON_SOURCES), [])

  const previousStates = useRef<NeonState[]>(Array(NEON_COUNT).fill('off'))
  const darkTime = useRef(0)

  useFrame((_, delta) => {
    const now = performance.now() / 1000
    updateNeons(now)

    let anyTurnedOn = false
    let humVolume = 0
    for (let i = 0; i < NEON_COUNT; i++) {
      const state = getNeonState(i, now)
      const source = NEON_SOURCES[i]
      // Le néon du jumpscare éclaire plus fort qu'un néon normal (voir
      // REVEAL_LIGHT_POWER) pour bien montrer le monstre.
      if (isNeonRevealed(i)) source.power = REVEAL_LIGHT_POWER
      else source.power = state === 'on' ? 1 : state === 'warning' ? warningPower() : 0

      const x = neonCenterX(i)
      const previous = previousStates.current[i]
      if (state !== previous) {
        if (state === 'on' && previous === 'off') anyTurnedOn = true
        if (state === 'warning') playNeonFlicker(0.5 * volumeAt(x, NEON_CORRIDOR_Z))
        if (state === 'off') playNeonOff(0.6 * volumeAt(x, NEON_CORRIDOR_Z))
        previousStates.current[i] = state
      }
      if (state !== 'off') humVolume = Math.max(humVolume, volumeAt(x, NEON_CORRIDOR_Z))
    }
    // Un seul "clac" d'allumage pour tout le couloir, pas un par néon
    if (anyTurnedOn) playNeonOn(0.6 * volumeAt(neonCenterX(0), NEON_CORRIDOR_Z))
    setNeonHum(humVolume > 0, 0.3 * humVolume)

    // Dans le noir : un tronçon éteint au-dessus du joueur (le grésillement
    // compte encore comme de la lumière), plus de DARKNESS_GRACE secondes.
    if (isPlayerDead()) {
      darkTime.current = 0
      setHeartbeat(false)
      return
    }
    const inCorridor =
      playerPosition.z >= NEON_CORRIDOR.minZ && playerPosition.z <= NEON_CORRIDOR.maxZ
    const index = inCorridor ? neonIndexAt(playerPosition.x) : null
    const inDarkness = index !== null && getNeonState(index, now) === 'off'
    darkTime.current = inDarkness ? darkTime.current + delta : 0
    setHeartbeat(inDarkness)
    if (darkTime.current > DARKNESS_GRACE) {
      darkTime.current = 0
      setHeartbeat(false)
      catchPlayer()
    }
  })

  return <PanelInstances positions={NEON_PANEL_POSITIONS} sources={NEON_SOURCES} scale={TUBE_SCALE} />
}

// Le monstre surgit dans l'axe du couloir, devant le joueur (du côté où il
// regarde, sauf s'il n'y a pas la place), et le néon au-dessus de lui se
// rallume au moment de la révélation. Calculé à la fin de la marge où le
// joueur bouge encore (voir deathState), d'après sa position à ce moment.
function catchPlayer() {
  triggerDeath({
    place: () => {
      const { yaw } = getLookState()
      // Avant du joueur selon son regard : (-sin(yaw), -cos(yaw)) ; on ne
      // garde que le sens le long du couloir (axe X).
      let direction = -Math.sin(yaw) >= 0 ? 1 : -1
      const roomAhead = (dir: number) => {
        const x = playerPosition.x + dir * JUMPSCARE_MONSTER_DISTANCE
        return x > NEON_CORRIDOR.minX + 0.4 && x < NEON_CORRIDOR.maxX - 0.4
      }
      if (!roomAhead(direction)) direction = -direction
      const monsterX = playerPosition.x + direction * JUMPSCARE_MONSTER_DISTANCE
      const revealIndex = neonIndexAt(monsterX)
      return {
        monsterX,
        monsterZ: NEON_CORRIDOR_Z,
        onReveal: () => setNeonReveal(revealIndex),
        onEnd: () => setNeonReveal(null),
      }
    },
  })
}

// --- Boutons muraux ---------------------------------------------------------

const BUTTON_OFF = new THREE.Color('#5a1410')
const BUTTON_ON = new THREE.Color('#ff3b2f')
const plateMaterial = new THREE.MeshStandardMaterial({ color: '#4a4a48', roughness: 0.7, metalness: 0.4 })

function WallButton({ id, wallX, z, facing }: { id: NeonButtonId; wallX: number; z: number; facing: 1 | -1 }) {
  const buttonMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: BUTTON_OFF.clone(), toneMapped: false }),
    [],
  )

  useEffect(
    () =>
      registerInteractable({
        id: `neon-button-${id}`,
        x: wallX + facing * 0.15,
        z,
        maxDistance: NEON_BUTTON_INTERACT_DISTANCE,
        label: 'Maintenir le bouton',
        onInteract: () => setLocalNeonButtonHeld(id, true),
        onRelease: () => setLocalNeonButtonHeld(id, false),
      }),
    [id, wallX, z, facing],
  )

  useFrame(() => {
    buttonMaterial.color.copy(isNeonButtonHeld(id) ? BUTTON_ON : BUTTON_OFF)
  })

  // Plaque contre le mur, bouton qui en dépasse vers la salle (facing)
  return (
    <group position={[wallX, NEON_BUTTON_Y, z]}>
      <mesh position={[facing * 0.02, 0, 0]} material={plateMaterial}>
        <boxGeometry args={[0.04, 0.3, 0.3]} />
      </mesh>
      <mesh position={[facing * 0.06, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={buttonMaterial}>
        <cylinderGeometry args={[0.08, 0.08, 0.05, 20]} />
      </mesh>
    </group>
  )
}

export function NeonCorridor() {
  return (
    <>
      <Neons />
      {NEON_BUTTONS.map((button) => (
        <WallButton key={button.id} {...button} />
      ))}
    </>
  )
}

// Debug énigme 8 : un joueur fantôme maintient le bouton le plus éloigné de
// soi. En solo : appuyer sur "_", traverser le couloir allumé ; réappuyer
// pour le retirer et voir l'obscurité partir de ce bouton.
registerDebugKey('Digit8', 'Énigme 8 : fantôme sur le bouton opposé (on/off)', () => {
  const current = getGhostNeonButton()
  if (current) {
    setGhostNeonButton(null)
    console.log(`[debug] fantôme retiré du bouton "${current}"`)
    return
  }
  const distance = (b: { wallX: number; z: number }) =>
    Math.hypot(b.wallX - playerPosition.x, b.z - playerPosition.z)
  const farthest = NEON_BUTTONS.reduce((a, b) => (distance(b) > distance(a) ? b : a))
  setGhostNeonButton(farthest.id)
  console.log(`[debug] fantôme posé sur le bouton "${farthest.id}"`)
})
