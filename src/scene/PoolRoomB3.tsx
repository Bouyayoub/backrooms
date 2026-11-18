import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { FLOOR_Y, POOL_ROOM_HEIGHT } from './dimensions'
import { RoundPillars } from './RoundPillars'
import { setCollider, removeCollider } from './colliders'
import { fitModel } from './fitModel'
import { ModelBoundary } from './ModelBoundary'
import { getEnvironmentMap } from './skinMaterial'
import { VentDucts } from './VentDucts'
import { LAMP_PATH, WallLampModel } from './PoolRoomB1'
import {
  B3,
  B3_DUCT,
  B3_PILLARS,
  B3_WALL_FACES,
  BEAM_Y,
  CEILING_Y,
  MIRROR_HEIGHT,
  MIRROR_INTERACT_DISTANCE,
  MIRROR_STEPS,
  MIRROR_TURN_TIME,
  type B3Layout,
  type MirrorDef,
} from '../gameplay/b3Config'
import {
  debugAlmostSolve,
  getB3Layout,
  getMirrorOrient,
  isB3Solved,
  onB3Solved,
  onB3Turn,
  stepB3,
  subscribeB3,
  traceBeam,
  turnMirror,
} from '../gameplay/b3State'
import { b3Entity } from '../gameplay/b3EntityState'
import { Entity66View } from '../gameplay/Entity66'
import { registerInteractable } from '../interaction/interactionState'
import { registerRoomDebug } from '../debug/debugKeys'
import { emitNoise } from '../gameplay/noiseState'
import { playerPosition } from '../player/playerState'
import { playMirrorRotate, playPuzzleSolved, playSystemStart } from '../audio/soundManager'

// SALLE B3 du niveau -1 : le laser et les miroirs (voir b3Config pour le
// plan et les dispositions, b3State pour le rayon). Le rayon est dessiné,
// pas éclairé : de simples traits lumineux, sans halo (aucune vraie lumière
// en plus, voir les règles d'éclairage). Les miroirs ne reflètent rien
// réellement : seule leur texture. Tout ce qui dépend de la disposition
// tirée (miroirs, laser, capteur) se replace si elle change (l'invité
// reçoit celle de l'hôte).

const MIRROR_PATH = '/models/props/mirror.glb'
const SENSOR_PATH = '/models/props/security_light.glb'
const LASER_PATH = '/models/props/laser_emitter.glb'

// Disposition en cours (re-rendu si elle change)
function useLayout() {
  const [layout, setLayout] = useState<B3Layout>(getB3Layout())
  useEffect(() => subscribeB3(() => setLayout(getB3Layout())), [])
  return layout
}

function volumeAt(x: number, z: number, reach = 20) {
  const distance = Math.hypot(playerPosition.x - x, playerPosition.z - z)
  return THREE.MathUtils.clamp(1 - (distance - 3) / reach, 0, 1)
}

// Rotation Y qui tourne la face avant du modèle (+Z) vers la normale
// d'orientation `steps` (angle k × 45° dans le plan x, z)
function yawOfSteps(steps: number) {
  return Math.PI / 2 - (steps * Math.PI * 2) / MIRROR_STEPS
}

// --- Laser ---------------------------------------------------------------------------
// Boîtier industriel (« Security Camera 02 », Poly Haven) accroché au
// plafond, hublot vers le bas, juste au-dessus du miroir fixe. Le modèle se
// fixe au mur par sa platine (plan z = 0), hublot vers +Z : tourné de 90°
// autour de X, la platine touche le plafond et le hublot vise le sol.
const LASER_SCALE = 2
// Centre du hublot dans le repère du modèle
const LASER_LENS = { y: 0.115, z: 0.33 }
const LENS_COLOR = new THREE.Color('#ffefc2').multiplyScalar(2.2)

function LaserModel() {
  const { scene } = useGLTF(LASER_PATH)
  const { model, materials } = useMemo(() => {
    const model = scene.clone(true)
    const materials: THREE.MeshStandardMaterial[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const material = (mesh.material as THREE.MeshStandardMaterial).clone()
      // Le hublot brille : c'est de là que part le rayon
      if (/glass/i.test(material.name)) {
        material.emissive = LENS_COLOR.clone()
        material.emissiveIntensity = 1
        material.opacity = 0.9
      }
      mesh.material = material
      materials.push(material)
    })
    return { model, materials }
  }, [scene])
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  return <primitive object={model} scale={LASER_SCALE} />
}

// Hauteur du point de sortie du rayon (le hublot)
const LASER_LENS_Y = CEILING_Y - LASER_LENS.z * LASER_SCALE

function Laser({ layout }: { layout: B3Layout }) {
  const { x, z } = layout.source
  return (
    // Rotation X de 90° : +Z du modèle (hublot) vers le bas, +Y vers +Z monde
    <group position={[x, CEILING_Y, z - LASER_LENS.y * LASER_SCALE]} rotation={[Math.PI / 2, 0, 0]}>
      <ModelBoundary name={LASER_PATH}>
        <LaserModel />
      </ModelBoundary>
    </group>
  )
}

// --- Rayon --------------------------------------------------------------------------
// De simples traits lumineux, sans halo : un jeu de tubes fins réutilisés
// (positionnés à chaque image), plus le trait vertical du laser au miroir fixe
const MAX_SEGMENTS = 12
const BEAM_RADIUS = 0.016
const beamMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0c8').multiplyScalar(2.5), toneMapped: false, fog: false })
const tubeGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true)

function Beam({ layout }: { layout: B3Layout }) {
  const segmentRefs = useRef<(THREE.Mesh | null)[]>([])
  const dropLength = LASER_LENS_Y - BEAM_Y

  useFrame((_, delta) => {
    const trace = traceBeam()
    stepB3(Math.min(delta, 0.1), trace)
    for (let i = 0; i < MAX_SEGMENTS; i++) {
      const mesh = segmentRefs.current[i]
      if (!mesh) continue
      const a = trace.points[i]
      const b = trace.points[i + 1]
      const length = a && b ? Math.hypot(b.x - a.x, b.z - a.z) : 0
      mesh.visible = length > 0.01
      if (!mesh.visible || !a || !b) continue
      mesh.position.set((a.x + b.x) / 2, BEAM_Y, (a.z + b.z) / 2)
      mesh.rotation.set(Math.PI / 2, Math.atan2(b.x - a.x, b.z - a.z), 0, 'YXZ')
      mesh.scale.set(BEAM_RADIUS, length, BEAM_RADIUS)
    }
  })

  return (
    <>
      {Array.from({ length: MAX_SEGMENTS }, (_, i) => (
        <mesh key={i} ref={(m) => void (segmentRefs.current[i] = m)} geometry={tubeGeometry} material={beamMaterial} visible={false} />
      ))}
      {/* Du hublot du laser au miroir fixe */}
      <mesh
        position={[layout.source.x, BEAM_Y + dropLength / 2, layout.source.z]}
        geometry={tubeGeometry}
        material={beamMaterial}
        scale={[BEAM_RADIUS, dropLength, BEAM_RADIUS]}
      />
    </>
  )
}

// --- Miroirs ---------------------------------------------------------------------------
// Le modèle (« Mirror B », Sketchfab, CC BY) : sa glace n'est qu'une texture
const MIRROR_ENV_INTENSITY = 0.5

function useMirrorModel(height: number) {
  const gl = useThree((state) => state.gl)
  const { scene } = useGLTF(MIRROR_PATH)
  const { model, materials } = useMemo(() => {
    const model = fitModel(scene, { height })
    const materials: THREE.MeshStandardMaterial[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const material = (mesh.material as THREE.MeshStandardMaterial).clone()
      material.envMap = getEnvironmentMap(gl)
      material.envMapIntensity = MIRROR_ENV_INTENSITY
      mesh.material = material
      materials.push(material)
    })
    return { model, materials }
  }, [scene, gl, height])
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])
  return model
}

function MirrorModel({ height }: { height: number }) {
  const model = useMirrorModel(height)
  return <primitive object={model} />
}

// Plateau tournant en fonte sous chaque miroir
const baseMaterial = new THREE.MeshStandardMaterial({ color: '#3d4245', metalness: 0.7, roughness: 0.45 })

function Mirror({ def }: { def: MirrorDef }) {
  const turnRef = useRef<THREE.Group>(null)
  // Orientation affichée (en pas, sans repli) : elle rattrape la vraie
  const shown = useRef(getMirrorOrient(def.index))
  const target = useRef(getMirrorOrient(def.index))
  const [solved, setSolved] = useState(isB3Solved())
  useEffect(
    () =>
      subscribeB3(() => {
        setSolved(isB3Solved())
        // Tours : toujours dans le même sens (+1 pas), on avance la cible
        const orient = getMirrorOrient(def.index)
        const current = ((target.current % MIRROR_STEPS) + MIRROR_STEPS) % MIRROR_STEPS
        target.current += (orient - current + MIRROR_STEPS) % MIRROR_STEPS
      }),
    [def.index],
  )
  useEffect(() => {
    const half = 0.32
    setCollider(`minus1-b3-mirror-${def.index}`, { minX: def.x - half, maxX: def.x + half, minZ: def.z - half, maxZ: def.z + half })
    return () => removeCollider(`minus1-b3-mirror-${def.index}`)
  }, [def])
  useEffect(() => {
    if (solved) return
    return registerInteractable({
      id: `minus1-b3-mirror-${def.index}`,
      x: def.x,
      z: def.z,
      maxDistance: MIRROR_INTERACT_DISTANCE,
      label: 'Tourner le miroir',
      onInteract: () => {
        turnMirror(def.index)
        // Le grincement s'entend jusque dans les conduits
        emitNoise(def.x, def.z, 'grind')
      },
    })
  }, [solved, def])
  useFrame((_, delta) => {
    const group = turnRef.current
    if (!group) return
    const step = delta / MIRROR_TURN_TIME
    shown.current = Math.min(target.current, shown.current + step)
    group.rotation.y = yawOfSteps(shown.current)
  })
  return (
    <group position={[def.x, FLOOR_Y, def.z]}>
      <mesh material={baseMaterial} position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.36, 0.4, 0.08, 24]} />
      </mesh>
      <group ref={turnRef} position={[0, 0.08, 0]}>
        <MirrorModel height={MIRROR_HEIGHT} />
      </group>
    </group>
  )
}

// Miroir fixe sous le laser : incliné, glace vers le haut et vers le départ
// du rayon, sur un pied ; il renvoie le laser à l'horizontale
const FIXED_MIRROR_HEIGHT = 1.0
function FixedMirror({ layout }: { layout: B3Layout }) {
  const { x, z, dir } = layout.source
  useEffect(() => {
    setCollider('minus1-b3-fixed-mirror', { minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4 })
    return () => removeCollider('minus1-b3-fixed-mirror')
  }, [x, z])
  return (
    <group position={[x, FLOOR_Y, z]}>
      <mesh material={baseMaterial} position={[0, (BEAM_Y - FLOOR_Y) / 2, 0]}>
        <cylinderGeometry args={[0.05, 0.08, BEAM_Y - FLOOR_Y, 10]} />
      </mesh>
      <mesh material={baseMaterial} position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.3, 0.34, 0.06, 20]} />
      </mesh>
      {/* Face avant (+Z) tournée vers le départ du rayon, puis relevée de 45° */}
      <group position={[0, BEAM_Y - FLOOR_Y, 0]} rotation={[0, Math.atan2(dir.x, dir.z), 0]}>
        <group rotation={[-Math.PI / 4, 0, 0]} position={[0, 0, 0]}>
          <group position={[0, -FIXED_MIRROR_HEIGHT / 2, 0]}>
            <MirrorModel height={FIXED_MIRROR_HEIGHT} />
          </group>
        </group>
      </group>
    </group>
  )
}

// --- Capteur ---------------------------------------------------------------------------
// Lampe de sécurité (Poly Haven) : son verre dépoli s'éclaire faiblement
// sous le rayon, puis brille une fois le capteur déclenché
const SENSOR_HEIGHT = 0.75
const SENSOR_GLASS_Y = 0.135
const SENSOR_IDLE = new THREE.Color('#3a1208')
const SENSOR_LIT = new THREE.Color('#ffd27a')

function SensorModel() {
  const { scene } = useGLTF(SENSOR_PATH)
  const { model, glowing } = useMemo(() => {
    const model = fitModel(scene, { height: SENSOR_HEIGHT })
    const glowing: THREE.MeshStandardMaterial[] = []
    model.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const clones = materials.map((source) => {
        const material = (source as THREE.MeshStandardMaterial).clone()
        if (/glass|bulb/i.test(material.name)) {
          material.emissive = SENSOR_IDLE.clone()
          material.emissiveIntensity = 1
          glowing.push(material)
        }
        return material
      })
      mesh.material = Array.isArray(mesh.material) ? clones : clones[0]
    })
    return { model, glowing }
  }, [scene])
  useEffect(() => () => glowing.forEach((material) => material.dispose()), [glowing])
  useFrame(({ clock }) => {
    const solved = isB3Solved()
    const lit = !solved && traceBeam().hitsSensor
    glowing.forEach((material) => {
      material.emissive.copy(solved || lit ? SENSOR_LIT : SENSOR_IDLE)
      material.emissiveIntensity = solved ? 2.4 : lit ? 0.8 + 0.4 * Math.sin(clock.elapsedTime * 20) : 1
    })
  })
  return <primitive object={model} />
}

// Rotation : face avant (+Z) vers la salle, selon le mur
const SENSOR_YAW = { west: Math.PI / 2, east: -Math.PI / 2, south: 0, north: Math.PI }

function Sensor({ layout }: { layout: B3Layout }) {
  const { x, z, wall } = layout.sensor
  return (
    <group position={[x, BEAM_Y - SENSOR_GLASS_Y, z]} rotation={[0, SENSOR_YAW[wall], 0]}>
      <ModelBoundary name={SENSOR_PATH}>
        <SensorModel />
      </ModelBoundary>
    </group>
  )
}

// --- Décor ------------------------------------------------------------------------------
const F = B3_WALL_FACES
const LAMPS = [
  { x: B3.minX + 6, z: F.south, yaw: 0, flicker: true },
  { x: B3.minX + 4, z: F.north, yaw: Math.PI, flicker: false },
]
function Lamps() {
  return (
    <>
      {LAMPS.map((lamp, i) => (
        <group key={i} position={[lamp.x, FLOOR_Y + 2.3, lamp.z]} rotation={[0, lamp.yaw, 0]}>
          <ModelBoundary name={LAMP_PATH}>
            <WallLampModel flicker={lamp.flicker} />
          </ModelBoundary>
        </group>
      ))}
    </>
  )
}

// --- Logique et sons ------------------------------------------------------------------
function B3Logic() {
  useEffect(
    () =>
      onB3Turn((index) => {
        const mirror = getB3Layout().mirrors[index]
        if (mirror) playMirrorRotate(volumeAt(mirror.x, mirror.z))
      }),
    [],
  )
  useEffect(
    () =>
      onB3Solved(() => {
        const { sensor } = getB3Layout()
        playSystemStart(volumeAt(sensor.x, sensor.z, 30))
        playPuzzleSolved()
      }),
    [],
  )
  return null
}

export function PoolRoomB3() {
  const layout = useLayout()
  return (
    <>
      <RoundPillars id="minus1-b3" pillars={B3_PILLARS} height={POOL_ROOM_HEIGHT} />
      <Laser layout={layout} />
      <ModelBoundary name={MIRROR_PATH}>
        <FixedMirror layout={layout} />
        {layout.mirrors.map((mirror) => (
          <Mirror key={`${layout.index}-${mirror.index}`} def={mirror} />
        ))}
      </ModelBoundary>
      <Beam layout={layout} />
      <Sensor layout={layout} />
      <VentDucts duct={B3_DUCT} />
      <Entity66View entity={b3Entity} attackBody="smiler" />
      <Lamps />
      <B3Logic />
    </>
  )
}

useGLTF.preload(MIRROR_PATH)
useGLTF.preload(SENSOR_PATH)
useGLTF.preload(LASER_PATH)

// --- Debug ------------------------------------------------------------------------------
registerRoomDebug(['minus1-b3'], 'A', 'Salle B3 : chaîne de miroirs orientée sauf le dernier (un tour à faire)', () => debugAlmostSolve())
registerRoomDebug(['minus1-b3'], 'B', 'Salle B3 : l’Entité 66 vient surgir à la grille regardée', () => {
  b3Entity.debugPeekRequested = true
})
