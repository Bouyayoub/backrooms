import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { FLOOR_Y } from './dimensions'
import { setCollider, removeCollider } from './colliders'
import { fitModel } from './fitModel'
import { ModelBoundary } from './ModelBoundary'
import { useSkinMaterial } from './skinMaterial'
import { CONCRETE_SKIN } from './roomThemes'
import { registerLightSources, type LightSource } from './lightPanelRegistry'
import { registerInteractable } from '../interaction/interactionState'
import { registerRoomDebug } from '../debug/debugKeys'
import { playFlapLatch } from '../audio/soundManager'
import {
  CABINET,
  CORK_BOARD,
  CORRIDOR_BATTERY,
  CORRIDOR_BOXES,
  HUB_LAMP_Y,
  HUB_LAMPS,
  MINUS2_HUB,
  STAIRWELL_OPENING,
  STAIRWELL_WIDTH,
  WORKBENCH,
} from '../gameplay/minus2Config'
import {
  debugGiveFlashlight,
  debugSetBattery,
  getBattery,
  hasFlashlight,
  isBatteryPicked,
  isLampTaken,
  pickBattery,
  refillBattery,
  takeFlashlight,
  useFlashlightVersion,
} from '../flashlight/flashlightState'
import { FlashlightMesh, FLASHLIGHT_LENGTH, FLASHLIGHT_RADIUS } from '../flashlight/FlashlightModel'
import { BATTERY_PICKUP_CHARGE } from '../flashlight/flashlightConfig'

// HUB DU NIVEAU -2 (décor et objets ; plan dans minus2Config). Les murs,
// le sol et le plafond de béton sont des RoomShell (voir Scene).

// Au hub seulement (dans le noir, voir DarkEntity)
const MINUS2_ZONES = ['minus2-hub'] as const
registerRoomDebug([...MINUS2_ZONES], 'A', 'Lampe torche en main, batterie pleine', debugGiveFlashlight)
registerRoomDebug([...MINUS2_ZONES], 'B', 'Batterie de la lampe à 15 %', () => debugSetBattery(0.15))

// --- Lampes murales -----------------------------------------------------------
// Ampoules à incandescence sous grille (modèle des poolrooms), lumière
// jaunâtre. Elles passent par le pool de lumières comme les dalles du
// plafond : une vraie lumière seulement quand le joueur est assez près, et
// l'ampoule ne brille que si elle en a une (éclat = glow).
const LAMP_PATH = '/models/props/caged_lamp.glb'
const LAMP_NODE = 'industrial_caged_sconce_a'
const LAMP_SCALE = 1.4
const LAMP_COLOR = new THREE.Color('#f2a94e')
const LAMP_GLOW = new THREE.Color('#ffc56b')
// La lumière part un peu devant l'ampoule (côté salle)
const LAMP_LIGHT_OFFSET = 0.35
// Plus forte qu'une dalle de plafond, et portée plus longue : quatre lampes
// seulement pour toute la salle (voir LightSource.power / reach)
const LAMP_POWER = 1.8
const LAMP_REACH = 1.35

const LAMP_SOURCES: LightSource[] = HUB_LAMPS.map((lamp) => ({
  position: new THREE.Vector3(
    lamp.x + Math.sin(lamp.yaw) * LAMP_LIGHT_OFFSET,
    HUB_LAMP_Y - 0.1,
    lamp.z + Math.cos(lamp.yaw) * LAMP_LIGHT_OFFSET,
  ),
  flicker: lamp.flicker,
  glow: 0,
  power: LAMP_POWER,
  reach: LAMP_REACH,
  color: LAMP_COLOR,
}))

function HubLamp({ source }: { source: LightSource }) {
  const { scene } = useGLTF(LAMP_PATH)
  const { model, materials } = useMemo(() => {
    const original = scene.getObjectByName(LAMP_NODE)
    const model = original ? original.clone(true) : new THREE.Group()
    model.position.set(0, 0, 0)
    const materials: THREE.MeshStandardMaterial[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const clone = (mesh.material as THREE.MeshStandardMaterial).clone()
      clone.emissive = LAMP_GLOW.clone()
      clone.emissiveIntensity = 0
      mesh.material = clone
      materials.push(clone)
    })
    return { model, materials }
  }, [scene])
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials])
  useFrame(() => {
    materials.forEach((m) => (m.emissiveIntensity = 1.6 * Math.min(1, source.glow)))
  })
  return <primitive object={model} scale={LAMP_SCALE} />
}

function HubLamps() {
  useEffect(() => registerLightSources(LAMP_SOURCES), [])
  return (
    <ModelBoundary name={LAMP_PATH}>
      {HUB_LAMPS.map((lamp, i) => (
        <group key={i} position={[lamp.x, HUB_LAMP_Y, lamp.z]} rotation={[0, lamp.yaw, 0]}>
          <HubLamp source={LAMP_SOURCES[i]} />
        </group>
      ))}
    </ModelBoundary>
  )
}

// --- Armoire technique (2 lampes torches) ----------------------------------------
// Repère de l'armoire : largeur en X, façade vers +Z ; tournée d'un quart de
// tour pour que la façade regarde la salle (+X).
const cabinetMaterial = new THREE.MeshStandardMaterial({ color: '#56604f', roughness: 0.6, metalness: 0.2 })
const cabinetInsideMaterial = new THREE.MeshStandardMaterial({ color: '#3c4238', roughness: 0.8, metalness: 0.1 })
const handleMaterial = new THREE.MeshStandardMaterial({ color: '#9a9a92', roughness: 0.35, metalness: 0.7 })
const SHEET = 0.02
// Portes grandes ouvertes (≈ 110°)
const DOOR_OPEN = 1.92

function Cabinet() {
  useFlashlightVersion()
  const { width: w, depth: d, height: h } = CABINET
  const lampY = CABINET.shelves[CABINET.lampShelf] + SHEET / 2 + FLASHLIGHT_RADIUS

  useEffect(() => {
    // Corps + portes ouvertes (elles dépassent de ~0,5 m devant)
    setCollider('minus2-cabinet', {
      minX: MINUS2_HUB.minX,
      maxX: CABINET.x + d / 2 + 0.45,
      minZ: CABINET.z - w / 2 - 0.2,
      maxZ: CABINET.z + w / 2 + 0.2,
      topY: FLOOR_Y + h,
    })
    return () => removeCollider('minus2-cabinet')
  }, [w, d, h])

  const owned = hasFlashlight()
  const freeLamp = [0, 1].find((index) => !isLampTaken(index))
  useEffect(() => {
    if (owned || freeLamp === undefined) return
    return registerInteractable({
      id: 'minus2-cabinet',
      x: CABINET.x + d / 2 + 0.3,
      z: CABINET.z,
      maxDistance: 1.8,
      label: 'Prendre une lampe torche',
      onInteract: () => {
        if (takeFlashlight(freeLamp)) playFlapLatch(0.6)
      },
    })
  }, [owned, freeLamp, d])

  return (
    <group position={[CABINET.x, FLOOR_Y, CABINET.z]} rotation={[0, Math.PI / 2, 0]}>
      {/* Fond, côtés, dessus */}
      <mesh position={[0, h / 2, -d / 2 + SHEET / 2]} material={cabinetInsideMaterial} receiveShadow>
        <boxGeometry args={[w, h, SHEET]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 - SHEET / 2), h / 2, 0]} material={cabinetMaterial} castShadow receiveShadow>
          <boxGeometry args={[SHEET, h, d]} />
        </mesh>
      ))}
      <mesh position={[0, h - SHEET / 2, 0]} material={cabinetMaterial} castShadow>
        <boxGeometry args={[w, SHEET, d]} />
      </mesh>
      {/* Étagères */}
      {CABINET.shelves.map((y) => (
        <mesh key={y} position={[0, y, 0]} material={cabinetInsideMaterial} receiveShadow>
          <boxGeometry args={[w - 2 * SHEET, SHEET, d - SHEET]} />
        </mesh>
      ))}
      {/* Portes ouvertes, chacune sur sa charnière (coin avant) */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (w / 2), 0, d / 2]} rotation={[0, -s * DOOR_OPEN, 0]}>
          <mesh position={[-s * (w / 4), h / 2, 0]} material={cabinetMaterial} castShadow receiveShadow>
            <boxGeometry args={[w / 2 - 0.005, h - 0.04, SHEET]} />
          </mesh>
          {/* Poignée, côté intérieur de la porte fermée = vers la salle ouverte */}
          <mesh position={[-s * (w / 2 - 0.06), h * 0.55, 0.02]} material={handleMaterial}>
            <boxGeometry args={[0.02, 0.16, 0.025]} />
          </mesh>
        </group>
      ))}
      {/* Les deux lampes, couchées sur l'étagère du milieu (vitre vers les
          côtés) ; une lampe prise disparaît */}
      {!isLampTaken(0) && (
        <FlashlightMesh position={[-0.12 + FLASHLIGHT_LENGTH / 2, lampY, 0.02]} rotation={[0, Math.PI / 2 + 0.25, 0]} />
      )}
      {!isLampTaken(1) && (
        <FlashlightMesh position={[0.3 - FLASHLIGHT_LENGTH / 2, lampY, -0.05]} rotation={[0, -Math.PI / 2 + 0.15, 0]} />
      )}
    </group>
  )
}

// --- Établi et carton de piles ------------------------------------------------------
const benchTopMaterial = new THREE.MeshStandardMaterial({ color: '#6b5236', roughness: 0.85 })
const benchFrameMaterial = new THREE.MeshStandardMaterial({ color: '#3d3f3c', roughness: 0.6, metalness: 0.4 })
const CARDBOARD_PATH = '/models/props/cardboard_box.glb'
const BATTERY_BOX_HEIGHT = 0.26

// Étiquette « PILES » écrite sur le carton (texture dessinée une fois)
function makeLabelTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#efe7cf'
  ctx.fillRect(0, 0, 256, 128)
  ctx.strokeStyle = '#2a2622'
  ctx.lineWidth = 6
  ctx.strokeRect(8, 8, 240, 112)
  ctx.fillStyle = '#2a2622'
  ctx.font = 'bold 54px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PILES', 128, 56)
  ctx.font = '22px Arial, sans-serif'
  ctx.fillText('1,5 V  ·  LR20', 128, 100)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function BatteryCarton() {
  const { scene } = useGLTF(CARDBOARD_PATH)
  const model = useMemo(() => fitModel(scene, { height: BATTERY_BOX_HEIGHT, width: 0.45, depth: 0.34 }), [scene])
  return <primitive object={model} />
}

function Workbench() {
  useFlashlightVersion()
  const { width: w, depth: d, height: h } = WORKBENCH
  const label = useMemo(makeLabelTexture, [])
  useEffect(() => () => label.dispose(), [label])

  useEffect(() => {
    setCollider('minus2-workbench', {
      minX: MINUS2_HUB.minX,
      maxX: WORKBENCH.x + d / 2,
      minZ: WORKBENCH.z - w / 2,
      maxZ: WORKBENCH.z + w / 2,
      topY: FLOOR_Y + h,
    })
    return () => removeCollider('minus2-workbench')
  }, [w, d, h])

  const owned = hasFlashlight()
  useEffect(() => {
    if (!owned) return
    return registerInteractable({
      id: 'minus2-battery-box',
      x: WORKBENCH.x + d / 2 + 0.3,
      z: WORKBENCH.z,
      maxDistance: 1.8,
      label: 'Changer les piles',
      onInteract: () => {
        if (getBattery() >= 1) return
        refillBattery()
        playFlapLatch(0.8)
      },
    })
  }, [owned, d])

  const legs = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const
  return (
    <group position={[WORKBENCH.x, FLOOR_Y, WORKBENCH.z]} rotation={[0, Math.PI / 2, 0]}>
      <mesh position={[0, h - 0.025, 0]} material={benchTopMaterial} castShadow receiveShadow>
        <boxGeometry args={[w, 0.05, d]} />
      </mesh>
      {legs.map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 0.04), (h - 0.05) / 2, sz * (d / 2 - 0.04)]} material={benchFrameMaterial} castShadow>
          <boxGeometry args={[0.04, h - 0.05, 0.04]} />
        </mesh>
      ))}
      {/* Traverse basse */}
      <mesh position={[0, 0.2, -d / 2 + 0.04]} material={benchFrameMaterial}>
        <boxGeometry args={[w - 0.08, 0.04, 0.03]} />
      </mesh>
      {/* Le carton de piles, étiquette tournée vers la salle */}
      <group position={[0.15, h, 0.02]} rotation={[0, 0.12, 0]}>
        <ModelBoundary name={CARDBOARD_PATH}>
          <BatteryCarton />
        </ModelBoundary>
        <mesh position={[0, BATTERY_BOX_HEIGHT * 0.5, 0.172]}>
          <planeGeometry args={[0.3, 0.15]} />
          <meshStandardMaterial map={label} roughness={0.9} />
        </mesh>
      </group>
      {/* Quelques piles sorties du carton */}
      <LooseBattery position={[-0.25, h + 0.019, 0.1]} rotation={[0, 0.6, Math.PI / 2]} />
      <LooseBattery position={[-0.33, h + 0.019, -0.02]} rotation={[0, -0.3, Math.PI / 2]} />
    </group>
  )
}

// --- Pile (grosse pile ronde, type LR20) -----------------------------------------------
const batteryBodyMaterial = new THREE.MeshStandardMaterial({ color: '#1c1c1e', roughness: 0.4, metalness: 0.3 })
const batteryBandMaterial = new THREE.MeshStandardMaterial({ color: '#c9862a', roughness: 0.35, metalness: 0.6 })
const batteryTipMaterial = new THREE.MeshStandardMaterial({ color: '#b8b8b0', roughness: 0.25, metalness: 0.9 })
const BATTERY_RADIUS = 0.017
const BATTERY_LENGTH = 0.06

function LooseBattery(props: { position: [number, number, number]; rotation?: [number, number, number] }) {
  return (
    <group {...props}>
      <mesh material={batteryBodyMaterial} castShadow>
        <cylinderGeometry args={[BATTERY_RADIUS, BATTERY_RADIUS, BATTERY_LENGTH * 0.62, 16]} />
      </mesh>
      <mesh position={[0, BATTERY_LENGTH * 0.4, 0]} material={batteryBandMaterial} castShadow>
        <cylinderGeometry args={[BATTERY_RADIUS, BATTERY_RADIUS, BATTERY_LENGTH * 0.2, 16]} />
      </mesh>
      <mesh position={[0, BATTERY_LENGTH * 0.53, 0]} material={batteryTipMaterial}>
        <cylinderGeometry args={[BATTERY_RADIUS * 0.35, BATTERY_RADIUS * 0.35, 0.006, 10]} />
      </mesh>
    </group>
  )
}

// Piles à ramasser en route : redonnent BATTERY_PICKUP_CHARGE (une fois)
function BatteryPickup({ id, x, z }: { id: string; x: number; z: number }) {
  useFlashlightVersion()
  const picked = isBatteryPicked(id)
  const owned = hasFlashlight()
  useEffect(() => {
    if (picked || !owned) return
    return registerInteractable({
      id: `minus2-battery-${id}`,
      x,
      z,
      maxDistance: 1.5,
      label: 'Ramasser les piles',
      onInteract: () => {
        if (pickBattery(id, BATTERY_PICKUP_CHARGE)) playFlapLatch(0.6)
      },
    })
  }, [id, x, z, picked, owned])
  if (picked) return null
  return (
    <group position={[x, FLOOR_Y + BATTERY_RADIUS, z]}>
      <LooseBattery position={[0, 0, 0]} rotation={[0, 0.4, Math.PI / 2]} />
      <LooseBattery position={[0.05, 0, 0.04]} rotation={[0, -0.9, Math.PI / 2]} />
    </group>
  )
}

// --- Tableau en liège --------------------------------------------------------------------
// Liège dessiné une fois (grains clairs et sombres sur fond brun) ; les
// objets à retrouver y seront épinglés plus tard
function makeCorkTexture() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#a57a4c'
  ctx.fillRect(0, 0, size, size)
  // Pseudo-aléatoire fixe : le même liège à chaque partie
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 9000; i++) {
    const shade = random()
    ctx.fillStyle = shade < 0.5 ? `rgba(70, 45, 22, ${0.25 + random() * 0.4})` : `rgba(214, 176, 122, ${0.2 + random() * 0.35})`
    const r = 0.6 + random() * 2.2
    ctx.beginPath()
    ctx.ellipse(random() * size, random() * size, r, r * (0.5 + random() * 0.5), random() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(CORK_BOARD.width / 1, CORK_BOARD.height / 1)
  return texture
}

const frameMaterial = new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.7 })
const PIN_COLORS = ['#c0392b', '#d4ac0d', '#2e86c1', '#c0392b', '#27ae60']
const FRAME = 0.05

function CorkBoard() {
  const cork = useMemo(makeCorkTexture, [])
  useEffect(() => () => cork.dispose(), [cork])
  const { width: w, height: h } = CORK_BOARD
  // Punaises plantées en attente des objets (repère du tableau)
  const pins = useMemo(() => {
    let seed = 3
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    return PIN_COLORS.map((color, i) => ({
      color,
      x: (random() - 0.5) * (w - 0.3),
      y: (random() - 0.5) * (h - 0.3),
      key: i,
    }))
  }, [w, h])

  return (
    <group position={[CORK_BOARD.x, CORK_BOARD.centerY, CORK_BOARD.z]} rotation={[0, -Math.PI / 2, 0]}>
      <mesh position={[0, 0, 0.01]} receiveShadow>
        <boxGeometry args={[w, h, 0.02]} />
        <meshStandardMaterial map={cork} roughness={0.95} />
      </mesh>
      {/* Cadre en bois */}
      {[-1, 1].map((s) => (
        <mesh key={`h${s}`} position={[0, s * (h / 2 + FRAME / 2), 0.02]} material={frameMaterial} castShadow>
          <boxGeometry args={[w + 2 * FRAME, FRAME, 0.04]} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`v${s}`} position={[s * (w / 2 + FRAME / 2), 0, 0.02]} material={frameMaterial} castShadow>
          <boxGeometry args={[FRAME, h, 0.04]} />
        </mesh>
      ))}
      {pins.map((pin) => (
        <mesh key={pin.key} position={[pin.x, pin.y, 0.03]}>
          <sphereGeometry args={[0.012, 10, 8]} />
          <meshStandardMaterial color={pin.color} roughness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

// --- Escalier d'arrivée (mur Sud) ---------------------------------------------------------
// Les premières marches de l'escalier qui descend des poolrooms, qui
// disparaissent dans le noir (voiles de plus en plus opaques). On ne
// remonte pas par là pour l'instant : un collider ferme l'ouverture.
const STEP_COUNT = 7
const STEP_RISE = 0.19
const STEP_RUN = 0.3
const STAIR_START_Z = MINUS2_HUB.minZ - 0.15
const STAIR_DEPTH = STEP_COUNT * STEP_RUN + 0.4
const STAIR_X = (STAIRWELL_OPENING.from + STAIRWELL_OPENING.to) / 2
const veilMaterials = [0.45, 0.65, 0.85, 1].map(
  (opacity) => new THREE.MeshBasicMaterial({ color: '#000000', transparent: opacity < 1, opacity, depthWrite: opacity >= 1, fog: false }),
)

function Stairwell() {
  const stepMaterial = useSkinMaterial(CONCRETE_SKIN, STAIRWELL_WIDTH, STEP_RUN, { x: STAIR_X, z: STAIR_START_Z })
  const wallMaterial = useSkinMaterial(CONCRETE_SKIN, STAIR_DEPTH, 3.2, { x: STAIR_X, z: STAIR_START_Z })
  useEffect(() => {
    setCollider('minus2-stairwell', {
      minX: STAIRWELL_OPENING.from,
      maxX: STAIRWELL_OPENING.to,
      minZ: STAIR_START_Z - STAIR_DEPTH,
      maxZ: MINUS2_HUB.minZ + 0.05,
    })
    return () => removeCollider('minus2-stairwell')
  }, [])
  const ceilingY = FLOOR_Y + 3.2
  const midZ = STAIR_START_Z - STAIR_DEPTH / 2
  return (
    <group>
      {Array.from({ length: STEP_COUNT }, (_, i) => {
        const top = FLOOR_Y + (i + 1) * STEP_RISE
        return (
          <mesh
            key={i}
            position={[STAIR_X, (FLOOR_Y + top) / 2, STAIR_START_Z - (i + 0.5) * STEP_RUN]}
            material={stepMaterial}
            receiveShadow
          >
            <boxGeometry args={[STAIRWELL_WIDTH, top - FLOOR_Y, STEP_RUN]} />
          </mesh>
        )
      })}
      {/* Parois et plafond de la cage d'escalier */}
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[STAIR_X + s * (STAIRWELL_WIDTH / 2), FLOOR_Y + 1.6, midZ]}
          rotation={[0, -s * (Math.PI / 2), 0]}
          material={wallMaterial}
        >
          <planeGeometry args={[STAIR_DEPTH, 3.2]} />
        </mesh>
      ))}
      <mesh position={[STAIR_X, ceilingY, midZ]} rotation={[Math.PI / 2, 0, 0]} material={wallMaterial}>
        <planeGeometry args={[STAIRWELL_WIDTH, STAIR_DEPTH]} />
      </mesh>
      {/* Voiles noirs : on devine 2-3 marches, puis plus rien. Jamais
          exactement sur la contremarche d'une marche (multiple de
          STEP_RUN) : les deux surfaces se disputeraient l'affichage et la
          marche grésillerait */}
      {veilMaterials.map((material, i) => (
        <mesh key={i} position={[STAIR_X, FLOOR_Y + 1.6, STAIR_START_Z - 0.68 - i * 0.45]} material={material}>
          <planeGeometry args={[STAIRWELL_WIDTH, 3.2]} />
        </mesh>
      ))}
    </group>
  )
}

// --- Couloir de test -----------------------------------------------------------------------
// Cartons posés contre les murs : des formes à découvrir dans le faisceau
function CorridorBox({ x, z, yaw, size, index }: { x: number; z: number; yaw: number; size: number; index: number }) {
  const { scene } = useGLTF(CARDBOARD_PATH)
  const model = useMemo(() => {
    const fitted = fitModel(scene, { height: size * 0.75, width: size, depth: size * 0.8 })
    fitted.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
    })
    return fitted
  }, [scene, size])
  useEffect(() => {
    const half = size * 0.5
    setCollider(`minus2-box-${index}`, { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, topY: FLOOR_Y + size * 0.75 })
    return () => removeCollider(`minus2-box-${index}`)
  }, [x, z, size, index])
  return (
    <group position={[x, FLOOR_Y, z]} rotation={[0, yaw, 0]}>
      <primitive object={model} />
    </group>
  )
}

export function Minus2Hub() {
  return (
    <>
      <HubLamps />
      <Cabinet />
      <Workbench />
      <CorkBoard />
      <Stairwell />
      <ModelBoundary name={CARDBOARD_PATH}>
        {CORRIDOR_BOXES.map((box, i) => (
          <CorridorBox key={i} index={i} {...box} />
        ))}
      </ModelBoundary>
      <BatteryPickup {...CORRIDOR_BATTERY} />
    </>
  )
}
