import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

// OBJETS FAITS EN CODE, faute de modèle libre de droits : le panneau stop
// (posé au sol) et les tags (sur un mur). Placement : WorldObjects.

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

export function StopSign() {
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
    <group rotation={[0, 0, 0.05]}>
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

// --- Tags (bombe de peinture sur le papier peint) -------------------------------------
const TAG_WIDTH = 1.9
const TAG_HEIGHT = 1.1

// Lettres tracées à la bombe : des traits, repère de 768 px de large
const LETTERS: Record<'no-exit' | 'exit', [number, number][][]> = {
  'no-exit': [
    [[60, 250], [60, 90], [140, 250], [140, 90]],
    [[230, 170], [215, 100], [180, 100], [168, 170], [180, 245], [215, 245], [230, 170]],
    [[400, 95], [310, 95], [310, 250], [405, 250]],
    [[310, 170], [385, 168]],
    [[435, 90], [520, 250]],
    [[520, 90], [435, 250]],
    [[565, 90], [565, 250]],
    [[600, 95], [710, 95]],
    [[655, 95], [655, 250]],
  ],
  exit: [
    [[150, 95], [60, 95], [60, 250], [155, 250]],
    [[60, 170], [135, 168]],
    [[185, 90], [270, 250]],
    [[270, 90], [185, 250]],
    [[315, 90], [315, 250]],
    [[350, 95], [460, 95]],
    [[405, 95], [405, 250]],
    [[520, 172], [710, 172]],
    [[640, 110], [710, 172], [640, 236]],
  ],
}

function makeTagTexture(text: 'no-exit' | 'exit') {
  const w = 768
  const h = Math.round((w * TAG_HEIGHT) / TAG_WIDTH)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  c.lineCap = c.lineJoin = 'round'
  const draw = (color: string, width: number, blur: number) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.shadowColor = color
    c.shadowBlur = blur
    for (const points of LETTERS[text]) {
      c.beginPath()
      points.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)))
      c.stroke()
    }
  }
  draw('rgba(20, 16, 14, 0.9)', 24, 14)
  draw('rgba(126, 22, 26, 0.95)', 14, 4)
  c.shadowBlur = 0
  c.fillStyle = 'rgba(126, 22, 26, 0.85)'
  for (const x of text === 'exit' ? [62, 187, 315, 405] : [62, 140, 312, 565, 655]) c.fillRect(x - 3, 250, 6, 30 + ((x * 37) % 90))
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

export function Tag({ text }: { text: 'no-exit' | 'exit' }) {
  const texture = useMemo(() => makeTagTexture(text), [text])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh rotation={[0, 0, 0.04]}>
      <planeGeometry args={[TAG_WIDTH, TAG_HEIGHT]} />
      <meshLambertMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}
