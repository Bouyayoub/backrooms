import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { FLOOR_Y, WALL_THICKNESS } from '../scene/dimensions'
import { FittedModel } from '../scene/FittedModel'
import { setCollider, removeCollider } from '../scene/colliders'
import { registerDetectable } from '../photo/objectDetection'
import { getZoneBounds } from '../scene/zoneConfig'

// OBJETS À PHOTOGRAPHIER DU NIVEAU 0 (liste : board/objectives ; l'ours en
// peluche est à part, voir TeddyBear) : deux panneaux stop, une chaise à
// l'envers, un tag. Le panneau et le tag sont faits en code, faute de modèle
// libre de droits.

const MAX_PHOTO_DISTANCE = 8

// Rend un objet photographiable : sphère de `radius` m autour de (x, y, z)
function useDetectable(instanceId: string, objectiveId: string, x: number, y: number, z: number, radius: number) {
  useEffect(
    () =>
      registerDetectable({
        instanceId,
        objectiveId,
        center: new THREE.Vector3(x, y, z),
        radius,
        maxDistance: MAX_PHOTO_DISTANCE,
      }),
    [instanceId, objectiveId, x, y, z, radius],
  )
}

function useObstacle(id: string, x: number, z: number, half: number, height: number) {
  useEffect(() => {
    setCollider(id, { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, topY: FLOOR_Y + height, blocksCamera: false })
    return () => removeCollider(id)
  }, [id, x, z, half, height])
}

// --- Panneau stop -------------------------------------------------------------
const SIGN_RADIUS = 0.38 // du centre aux coins
const SIGN_Y = 1.95 // hauteur du centre
const postMaterial = new THREE.MeshStandardMaterial({ color: '#8b8f90', roughness: 0.5, metalness: 0.4 })
const baseMaterial = new THREE.MeshStandardMaterial({ color: '#6f6d68', roughness: 0.95 })

function octagon(radius: number) {
  const shape = new THREE.Shape()
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI / 8 + (i * Math.PI) / 4
    const x = Math.cos(angle) * radius
    const y = Math.sin(angle) * radius
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  return shape
}

function makeStopTexture() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  const path = (radius: number) => {
    c.beginPath()
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI / 8 + (i * Math.PI) / 4
      c.lineTo(size / 2 + Math.cos(angle) * radius, size / 2 + Math.sin(angle) * radius)
    }
    c.closePath()
  }
  c.fillStyle = '#e9e5dc'
  c.fillRect(0, 0, size, size)
  c.fillStyle = '#a81d1b'
  path(size * 0.47)
  c.fill()
  c.fillStyle = '#e9e5dc'
  c.font = 'bold 168px Arial, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText('STOP', size / 2, size / 2 + 10)
  // Salissures : il est là depuis longtemps
  for (let i = 0; i < 60; i++) {
    c.fillStyle = `rgba(40, 26, 12, ${0.03 + Math.random() * 0.06})`
    c.beginPath()
    c.arc(Math.random() * size, Math.random() * size, 8 + Math.random() * 50, 0, Math.PI * 2)
    c.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function StopSign({ id, x, z, yaw, lean = 0 }: { id: string; x: number; z: number; yaw: number; lean?: number }) {
  useDetectable(id, 'stop-sign', x, FLOOR_Y + SIGN_Y, z, SIGN_RADIUS)
  useObstacle(id, x, z, 0.22, SIGN_Y)
  const { plate, material } = useMemo(() => {
    const plate = new THREE.ShapeGeometry(octagon(SIGN_RADIUS))
    // Coordonnées de texture : le carré qui contient l'octogone
    const position = plate.getAttribute('position')
    const uv = plate.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, 0.5 + position.getX(i) / (2 * SIGN_RADIUS), 0.5 + position.getY(i) / (2 * SIGN_RADIUS))
    }
    return { plate, material: new THREE.MeshStandardMaterial({ map: makeStopTexture(), roughness: 0.55 }) }
  }, [])
  useEffect(
    () => () => {
      plate.dispose()
      material.map?.dispose()
      material.dispose()
    },
    [plate, material],
  )
  return (
    <group position={[x, FLOOR_Y, z]} rotation={[0, yaw, lean]}>
      <mesh position={[0, 0.06, 0]} material={baseMaterial} receiveShadow>
        <cylinderGeometry args={[0.2, 0.24, 0.12, 16]} />
      </mesh>
      <mesh position={[0, (SIGN_Y + 0.3) / 2, 0]} material={postMaterial}>
        <cylinderGeometry args={[0.03, 0.03, SIGN_Y + 0.3, 12]} />
      </mesh>
      <mesh position={[0, SIGN_Y, 0.036]} geometry={plate} material={material} />
      <mesh position={[0, SIGN_Y, 0.034]} rotation={[0, Math.PI, 0]} geometry={plate} material={postMaterial} />
    </group>
  )
}

// --- Chaise à l'envers -----------------------------------------------------------
const CHAIR_PATH = '/models/props/chair.glb'
const CHAIR_HEIGHT = 0.95

function UpsideDownChair({ x, z, yaw }: { x: number; z: number; yaw: number }) {
  useDetectable('upside-down-chair-1', 'upside-down-chair', x, FLOOR_Y + CHAIR_HEIGHT / 2, z, 0.5)
  useObstacle('upside-down-chair', x, z, 0.28, CHAIR_HEIGHT)
  return (
    <group position={[x, FLOOR_Y + CHAIR_HEIGHT, z]} rotation={[0, yaw, Math.PI]}>
      <FittedModel path={CHAIR_PATH} height={CHAIR_HEIGHT} />
    </group>
  )
}

// --- Tag (bombe de peinture sur le papier peint) -------------------------------------
const TAG_WIDTH = 1.9
const TAG_HEIGHT = 1.1

function makeTagTexture() {
  const w = 768
  const h = Math.round((w * TAG_HEIGHT) / TAG_WIDTH)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  c.lineCap = c.lineJoin = 'round'
  // Lettrage rapide « NO EXIT » : traits épais, bord flou, coulures
  const strokes: [number, number][][] = [
    [[60, 250], [60, 90], [140, 250], [140, 90]],
    [[230, 170], [215, 100], [180, 100], [168, 170], [180, 245], [215, 245], [230, 170]],
    [[400, 95], [310, 95], [310, 250], [405, 250]],
    [[310, 170], [385, 168]],
    [[435, 90], [520, 250]],
    [[520, 90], [435, 250]],
    [[565, 90], [565, 250]],
    [[600, 95], [710, 95]],
    [[655, 95], [655, 250]],
  ]
  const draw = (color: string, width: number, blur: number) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.shadowColor = color
    c.shadowBlur = blur
    for (const points of strokes) {
      c.beginPath()
      points.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)))
      c.stroke()
    }
  }
  draw('rgba(20, 16, 14, 0.9)', 24, 14)
  draw('rgba(126, 22, 26, 0.95)', 14, 4)
  c.shadowBlur = 0
  c.fillStyle = 'rgba(126, 22, 26, 0.85)'
  for (const x of [62, 140, 312, 565, 655]) c.fillRect(x - 3, 250, 6, 30 + ((x * 37) % 90))
  c.strokeStyle = 'rgba(20, 16, 14, 0.85)'
  c.lineWidth = 10
  c.beginPath()
  c.moveTo(50, 330)
  c.quadraticCurveTo(380, 390, 720, 310)
  c.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function GraffitiTag({ x, z }: { x: number; z: number }) {
  const y = FLOOR_Y + 1.55
  useDetectable('graffiti-tag-1', 'graffiti-tag', x, y, z, TAG_WIDTH * 0.35)
  const texture = useMemo(() => makeTagTexture(), [])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={[x, y, z]} rotation={[0, 0, 0.04]}>
      <planeGeometry args={[TAG_WIDTH, TAG_HEIGHT]} />
      <meshLambertMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}

// --- Emplacements ----------------------------------------------------------------
const HUB = getZoneBounds('hub')
const SYNC = getZoneBounds('sync-buttons-room')
const VENT_EXIT = getZoneBounds('vent-exit-room')
const CODE_B = getZoneBounds('code-b-room')

export function Level0Objects() {
  return (
    <>
      {/* Salle des boutons synchronisés : dans le coin de la porte */}
      <StopSign id="stop-sign-1" x={SYNC.maxX - 1.1} z={SYNC.maxZ - 1.1} yaw={-Math.PI * 0.75} lean={0.05} />
      {/* Salle B, derrière le conduit */}
      <StopSign id="stop-sign-2" x={VENT_EXIT.minX + 1} z={VENT_EXIT.maxZ - 1} yaw={Math.PI * 0.75} lean={-0.08} />
      {/* Salle du circuit : coin du fond */}
      <UpsideDownChair x={CODE_B.maxX - 0.9} z={CODE_B.minZ + 0.9} yaw={0.6} />
      {/* Hub : au fond, derrière la rangée de piliers, à côté de l'ascenseur */}
      <GraffitiTag x={5.6} z={HUB.minZ + WALL_THICKNESS / 2 + 0.012} />
    </>
  )
}
