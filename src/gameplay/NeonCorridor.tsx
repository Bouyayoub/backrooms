import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { registerLightSources, type LightSource } from '../scene/lightPanelRegistry'
import { ModelBoundary } from '../scene/ModelBoundary'
import { IndustrialButton } from './IndustrialButton'
import { registerInteractable } from '../interaction/interactionState'
import { getLookState } from '../input/lookInput'
import { playerPosition } from '../player/playerState'
import { registerRoomDebug } from '../debug/debugKeys'
import { isPlayerDead, isPlayerLocked, triggerDeath } from '../death/deathState'
import { JUMPSCARE_MONSTER_DISTANCE, REVEAL_LIGHT_POWER } from '../death/jumpscareConfig'
import { setHeartbeat } from '../audio/soundManager'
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

// Réglette fluorescente (modèle "Weathered Fluorescent Light", voir
// CREDITS.md), fixée au plafond dans l'axe du couloir
const FIXTURE_PATH = '/models/props/fluorescent_tube.glb'
const FIXTURE_LENGTH = 1.25
// Éclat du tube allumé (intensité d'émission de son matériau)
const FIXTURE_EMISSIVE_INTENSITY = 1.2

// Grésillement : le néon et sa lumière clignotent au hasard
function warningPower() {
  return Math.random() > 0.45 ? 1 : 0.1
}

// --- Néons ------------------------------------------------------------------

// Une source de lumière par néon, déclarée au pool comme les dalles des
// plafonds ; on pilote ensuite leur "alimentation" (power) chaque frame. Le
// couloir ne bouge pas : créées une fois pour toutes.
const NEON_SOURCES: LightSource[] = []
for (let i = 0; i < NEON_COUNT; i++) {
  const x = neonCenterX(i)
  NEON_SOURCES.push({
    position: new THREE.Vector3(x, CEILING_Y - LIGHT_SOURCE_DROP, NEON_CORRIDOR_Z),
    flicker: false,
    glow: 0,
    power: 0,
  })
}

function Neons() {
  useEffect(() => registerLightSources(NEON_SOURCES), [])

  const darkTime = useRef(0)

  useFrame((_, delta) => {
    const now = performance.now() / 1000
    updateNeons(now)

    for (let i = 0; i < NEON_COUNT; i++) {
      const state = getNeonState(i, now)
      const source = NEON_SOURCES[i]
      // Le néon du jumpscare éclaire plus fort qu'un néon normal (voir
      // REVEAL_LIGHT_POWER) pour bien montrer le monstre.
      if (isNeonRevealed(i)) source.power = REVEAL_LIGHT_POWER
      else source.power = state === 'on' ? 1 : state === 'warning' ? warningPower() : 0
    }

    const inCorridor =
      playerPosition.z >= NEON_CORRIDOR.minZ && playerPosition.z <= NEON_CORRIDOR.maxZ
    const index = inCorridor ? neonIndexAt(playerPosition.x) : null

    // Battements de cœur pendant tout le passage dans le couloir, allumé ou
    // éteint (du stress en continu). Coupés quand on en sort, ou au blocage
    // de la mort : la respiration du monstre prend alors le relais.
    setHeartbeat(index !== null && !isPlayerLocked())

    // Dans le noir : un tronçon éteint au-dessus du joueur (le grésillement
    // compte encore comme de la lumière), plus de DARKNESS_GRACE secondes.
    if (isPlayerDead()) {
      darkTime.current = 0
      return
    }
    const inDarkness = index !== null && getNeonState(index, now) === 'off'
    darkTime.current = inDarkness ? darkTime.current + delta : 0
    if (darkTime.current > DARKNESS_GRACE) {
      darkTime.current = 0
      catchPlayer()
    }
  })

  return (
    <ModelBoundary name={FIXTURE_PATH}>
      <NeonFixtures />
    </ModelBoundary>
  )
}

// Les 8 réglettes. Chacune a sa propre copie du matériau, dont l'éclat
// (émission) suit celui de sa source de lumière : allumée seulement quand
// le pool lui attribue une vraie lumière, comme les dalles des plafonds. Ce
// n'est qu'une valeur numérique : aucune recompilation de shader.
function NeonFixtures() {
  const { scene } = useGLTF(FIXTURE_PATH)
  const materialsRef = useRef<THREE.MeshStandardMaterial[]>([])

  const { fixtures, materials } = useMemo(() => {
    const fixtures: THREE.Group[] = []
    const materials: THREE.MeshStandardMaterial[] = []
    for (let i = 0; i < NEON_COUNT; i++) {
      const clone = scene.clone(true)
      clone.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (!mesh.isMesh) return
        const material = (mesh.material as THREE.MeshStandardMaterial).clone()
        material.emissiveIntensity = 0
        mesh.material = material
        materials.push(material)
      })

      // Taille voulue, longueur dans l'axe du couloir (X ; le modèle est
      // dans l'axe Z), dessus collé au plafond, centré sur son tronçon
      const size = new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3())
      clone.scale.setScalar(FIXTURE_LENGTH / Math.max(size.x, size.y, size.z))
      const fixture = new THREE.Group()
      fixture.add(clone)
      fixture.rotation.y = Math.PI / 2
      fixture.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(fixture)
      const center = box.getCenter(new THREE.Vector3())
      fixture.position.set(neonCenterX(i) - center.x, CEILING_Y - box.max.y, NEON_CORRIDOR_Z - center.z)
      fixtures.push(fixture)
    }
    return { fixtures, materials }
  }, [scene])

  useEffect(() => {
    materialsRef.current = materials
  }, [materials])

  useFrame(() => {
    materialsRef.current.forEach((material, i) => {
      material.emissiveIntensity = Math.min(1, NEON_SOURCES[i].glow) * FIXTURE_EMISSIVE_INTENSITY
    })
  })

  return (
    <>
      {fixtures.map((fixture, i) => (
        <primitive key={i} object={fixture} />
      ))}
    </>
  )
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

function WallButton({ id, wallX, z, facing }: { id: NeonButtonId; wallX: number; z: number; facing: 1 | -1 }) {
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

  // Le bouton industriel est modélisé à plat (bouton vers +Y) : on le
  // couche contre le mur, bouton tourné vers la salle (+X ou -X).
  return (
    <IndustrialButton
      position={[wallX, NEON_BUTTON_Y, z]}
      rotation={[0, 0, -facing * (Math.PI / 2)]}
      isHeld={() => isNeonButtonHeld(id)}
    />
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
// soi. En solo : appuyer sur la touche de debug, traverser le couloir
// allumé ; réappuyer pour le retirer et voir l'obscurité partir de ce
// bouton. Touche A côté salle B, touche B dans la salle C (où la touche A
// résout le Lights Out).
function toggleNeonGhost() {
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
}
registerRoomDebug(['vent-exit-room', 'neon-corridor'], 'A', 'Néons (énigme 8) : fantôme sur le bouton opposé (on/off)', toggleNeonGhost)
registerRoomDebug(['neon-end-room'], 'B', 'Néons (énigme 8) : fantôme sur le bouton opposé (on/off)', toggleNeonGhost)
