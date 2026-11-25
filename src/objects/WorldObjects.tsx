import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { setCollider, removeCollider } from '../scene/colliders'
import { ModelBoundary } from '../scene/ModelBoundary'
import { nearbyLightLevel } from '../scene/skinMaterial'
import { addRoomFill } from '../scene/roomFill'
import { registerDetectable } from '../photo/objectDetection'
import { playerPosition, requestTeleport } from '../player/playerState'
import { setLook } from '../input/lookInput'
import { WORLD_OBJECTS, type WorldObject } from './objectCatalog'
import { getLayout, reshuffleFloor, useLayout } from './objectLayout'
import type { Spot } from './objectSpots'
import { StopSign, Tag } from './CustomObjects'

// LES OBJETS DU DÉCOR, à photographier ou leurres (voir objectCatalog), à la
// place que le tirage leur a donnée (objectLayout). Tous montés en permanence
// (pas d'à-coup à l'ouverture d'une salle) ; un objet lointain n'est pas
// dessiné : le brouillard ou le noir le cachent de toute façon.

const SHOW_DISTANCE = 26
const MAX_PHOTO_DISTANCE = 8
// Lumière de la salle sur l'objet (voir scene/roomFill) : jaune au niveau 0,
// presque blanche aux poolrooms dont le carrelage en renvoie toujours un peu,
// aucune au -2 où seule la lampe torche éclaire. `base` : même loin des
// lampes ; `lit` : en plus, juste dessous.
const ROOM_FILL = {
  0: { tint: '#ffdf9a', base: 0.09, lit: 0.14 },
  [-1]: { tint: '#f1ead9', base: 0.21, lit: 0.1 },
  [-2]: { tint: '#000000', base: 0, lit: 0 },
}
// Au -2, le faisceau tape de près sur de petits objets : sans cela, tous
// sortent blancs
const BEAM_DIM = 0.5
const LIGHT_CHECK_FRAMES = 12

type Dimensions = { width: number; height: number; depth: number }

// Modèle mis en place : couché / retourné / tourné, à la bonne taille, centré,
// base au sol
function prepare(scene: THREE.Object3D, { kind, floor }: WorldObject) {
  const model = scene.clone(true)
  const materials: THREE.MeshStandardMaterial[] = []
  model.traverse((object) => {
    const mesh = object as THREE.Mesh
    const source = mesh.material as THREE.MeshStandardMaterial | undefined
    if (!mesh.isMesh || !source || !('metalness' in source)) return
    // Copie : la lumière dépend de la place de CET objet
    const material = source.clone()
    addRoomFill(material, ROOM_FILL[floor].tint)
    if (floor === -2) material.color.multiplyScalar(BEAM_DIM)
    mesh.material = material
    materials.push(material)
  })
  const turned = new THREE.Group()
  turned.add(model)
  if (kind.flat) model.rotation.x -= Math.PI / 2
  if (kind.upsideDown) model.rotation.z += Math.PI
  turned.rotation.y = kind.turn ?? 0
  const root = new THREE.Group()
  root.add(turned)
  const box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  root.scale.setScalar(kind.size / Math.max(size.x, size.y, size.z))
  box.setFromObject(root)
  const center = box.getCenter(new THREE.Vector3())
  root.position.set(-center.x, -box.min.y, -center.z)
  box.getSize(size)
  return { root, materials, dimensions: { width: size.x, height: size.y, depth: size.z } }
}

type PlacedProps = {
  object: WorldObject
  spot: Spot
  dimensions: Dimensions
  materials?: THREE.MeshStandardMaterial[]
  children: React.ReactNode
}

function Placed({ object, spot, dimensions, materials, children }: PlacedProps) {
  const frame = useRef(Math.floor(Math.random() * LIGHT_CHECK_FRAMES))
  const groupRef = useRef<THREE.Group>(null)
  const { width, height, depth } = dimensions
  const { wall, aim } = object.kind

  useEffect(
    () =>
      registerDetectable({
        instanceId: object.id,
        objectiveId: object.objective ?? `decoy:${object.id}`,
        center: new THREE.Vector3(spot.x, wall ? spot.y : spot.y + (aim?.y ?? height / 2), spot.z),
        radius: aim?.radius ?? Math.max(0.2, Math.max(width, height, depth) * (wall ? 0.35 : 0.5)),
        maxDistance: MAX_PHOTO_DISTANCE,
      }),
    [object, spot, wall, aim, width, height, depth],
  )

  // Seuls les objets encombrants arrêtent le joueur
  useEffect(() => {
    if (wall || height < 0.35 || Math.max(width, depth) < 0.35) return
    const id = `object-${object.id}`
    const half = Math.max(0.15, Math.min(width, depth) * 0.45)
    setCollider(id, { minX: spot.x - half, maxX: spot.x + half, minZ: spot.z - half, maxZ: spot.z + half, topY: spot.y + height, blocksCamera: false })
    return () => removeCollider(id)
  }, [object, spot, wall, width, height, depth])

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    group.visible = Math.hypot(playerPosition.x - spot.x, playerPosition.z - spot.z) < SHOW_DISTANCE
    if (!group.visible || !materials || ++frame.current % LIGHT_CHECK_FRAMES !== 0) return
    const { base, lit } = ROOM_FILL[object.floor]
    const level = lit > 0 ? base + lit * nearbyLightLevel(spot.x, spot.z) : 0
    for (const material of materials) material.emissiveIntensity = level
  })

  return (
    <group ref={groupRef} position={[spot.x, spot.y, spot.z]} rotation={[0, spot.yaw, 0]}>
      {children}
    </group>
  )
}

function ModelObject({ object, spot, path }: { object: WorldObject; spot: Spot; path: string }) {
  const { scene } = useGLTF(path)
  const { root, dimensions, materials } = useMemo(() => prepare(scene, object), [scene, object])
  return (
    <Placed object={object} spot={spot} dimensions={dimensions} materials={materials}>
      <primitive object={root} />
    </Placed>
  )
}

const TAG_DIMENSIONS: Dimensions = { width: 1.9, height: 1.1, depth: 0.02 }
const STOP_DIMENSIONS: Dimensions = { width: 0.5, height: 2.25, depth: 0.5 }

function CustomObject({ object, spot }: { object: WorldObject; spot: Spot }) {
  const { custom } = object.kind
  if (custom === 'stop-sign') {
    return (
      <Placed object={object} spot={spot} dimensions={STOP_DIMENSIONS}>
        <StopSign />
      </Placed>
    )
  }
  return (
    <Placed object={object} spot={spot} dimensions={TAG_DIMENSIONS}>
      <Tag text={custom === 'tag-exit' ? 'exit' : 'no-exit'} />
    </Placed>
  )
}

export function WorldObjects() {
  const layout = useLayout()
  return (
    <>
      {WORLD_OBJECTS.map((object) => {
        const spot = layout.get(object.id)
        if (!spot) return null
        const path = object.kind.model
        return (
          <ModelBoundary key={object.id} name={path ?? object.id}>
            {path ? <ModelObject object={object} spot={spot} path={path} /> : <CustomObject object={object} spot={spot} />}
          </ModelBoundary>
        )
      })}
    </>
  )
}

// Développement, dans la console : __objects() liste les objets et leur
// place, __goTo('canard' en anglais, ex. 'duck') mène devant l'un d'eux,
// __reshuffle(0) retire les places d'un étage
if (import.meta.env.DEV) {
  Object.assign(window, {
    __objects: () =>
      console.table(
        WORLD_OBJECTS.map(({ id, floor, objective }) => {
          const spot = getLayout().get(id)
          return { id, étage: floor, type: objective ? 'à photographier' : 'leurre', x: spot?.x.toFixed(1), z: spot?.z.toFixed(1) }
        }),
      ),
    __goTo: (name: string, distance = 1.8) => {
      const object = WORLD_OBJECTS.find(({ id }) => id.includes(name))
      const spot = object && getLayout().get(object.id)
      if (!spot) return 'objet inconnu'
      requestTeleport(spot.x + Math.sin(spot.yaw) * distance, spot.z + Math.cos(spot.yaw) * distance, spot.y)
      setLook(spot.yaw, object.kind.wall ? 0 : -Math.atan2(1.2, distance))
      return object.id
    },
    __reshuffle: reshuffleFloor,
  })
}
