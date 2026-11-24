import { useEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { FLOOR_Y } from './dimensions'
import { setCollider, removeCollider } from './colliders'
import { fitModel } from './fitModel'
import { ModelBoundary } from './ModelBoundary'
import { getZoneBounds } from './zoneConfig'
import { registerInteractable } from '../interaction/interactionState'
import { openBoard } from '../board/boardState'

// TABLEAU BLANC DU HUB DES POOLROOMS (niveau -1) : le tableau d'objectifs de
// l'étage. Sur pieds, en biais au bord du bassin de gauche, tourné vers la
// sortie de l'ascenseur. Le modèle est vierge ; les notes au feutre
// (hydrostatique, croquis d'un bassin) sont dessinées en code sur la face
// blanche.

const MODEL_PATH = '/models/props/white_board.glb'
const PANEL_NAME = '02__0' // le panneau (face blanche vers -Z, liège derrière)
const HEIGHT = 2.05
const HALF_WIDTH = 1.09
const COLLIDER_STEPS = 6

const HUB = getZoneBounds('minus1-hub')
// Au bord du bassin Est (à gauche en sortant de l'ascenseur), côté allée
const X = (HUB.minX + HUB.maxX) / 2 + 2.15
const Z = HUB.minZ + 6.2
// La face blanche (-Z du modèle) regarde vers l'ascenseur, de biais
const YAW = 0.55

// Épaisseur du cadre du panneau (part de sa largeur / hauteur)
const FRAME_X = 0.035
const FRAME_Y = 0.065

function makeNotesTexture(aspect: number) {
  const w = 1024
  const h = Math.round(w / aspect)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  const write = (text: string, x: number, y: number, size: number, color: string, tilt = 0) => {
    c.save()
    c.translate(x, y)
    c.rotate(tilt)
    c.font = `${size}px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive`
    c.fillStyle = color
    c.fillText(text, 0, 0)
    c.restore()
  }
  const line = (points: [number, number][], color: string, width = 3) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.lineCap = c.lineJoin = 'round'
    c.beginPath()
    points.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)))
    c.stroke()
  }
  const BLACK = '#1d1f24'
  const BLUE = '#1d4f9c'
  const RED = '#b3231f'
  // Colonne de gauche : formules
  write('P = P₀ + ρ · g · h', 40, 85, 44, BLACK, -0.015)
  write('Q = v · S', 40, 155, 40, BLUE)
  write('v = √(2 g Δh)', 40, 220, 40, BLUE, 0.01)
  line([[36, 250], [400, 246]], BLACK)
  write('ρ ≈ 998 kg/m³', 40, 305, 34, BLACK)
  write('pH 7,2 — stable', 40, 360, 34, BLACK)
  write('T = 29 °C (pourquoi ?)', 40, 415, 34, RED, -0.02)
  // Croquis : coupe d'un bassin, cotes et niveau d'eau
  line([[500, 150], [570, 150], [570, 350], [870, 350], [870, 150], [960, 150]], BLACK, 4)
  const wave: [number, number][] = []
  for (let x = 574; x <= 866; x += 6) wave.push([x, 195 + Math.sin(x / 14) * 5])
  line(wave, BLUE)
  line([[915, 195], [915, 350]], RED)
  line([[906, 208], [915, 195], [924, 208]], RED)
  line([[906, 337], [915, 350], [924, 337]], RED)
  write('h = ?', 930, 285, 32, RED)
  write('P₀', 700, 140, 34, BLACK)
  for (const x of [620, 690, 760, 830]) {
    line([[x, 270], [x, 325]], BLUE, 2)
    line([[x - 7, 314], [x, 326], [x + 7, 314]], BLUE, 2)
  }
  write('fond non mesuré', 590, 400, 32, RED, 0.02)
  // Bas : phrase entourée
  write("l'eau revient toujours au même niveau", 300, h - 50, 36, BLACK, -0.01)
  c.strokeStyle = RED
  c.lineWidth = 3
  c.beginPath()
  c.ellipse(650, h - 62, 395, 38, -0.01, 0, Math.PI * 2)
  c.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function Whiteboard() {
  const { scene } = useGLTF(MODEL_PATH)
  const { model, panel } = useMemo(() => {
    const clone = fitModel(scene, { height: HEIGHT })
    clone.updateMatrixWorld(true)
    // Cadre et pieds en métal dans le fichier : sans reflets
    // d'environnement, ils sortiraient noirs
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const material = (mesh.material as THREE.MeshStandardMaterial).clone()
      material.metalness = 0
      material.metalnessMap = null
      material.roughness = 0.55
      material.roughnessMap = null
      // Les lampes du plafond, jaunes, frôlent le panneau : sans ce relevé
      // (plus fort dans le bleu), le blanc sortait beige foncé. Simple teinte,
      // pas d'émission : il ne brille pas quand la salle est éteinte
      material.color.setRGB(1.7, 1.8, 2.3)
      mesh.material = material
    })
    const mesh = clone.getObjectByName(PANEL_NAME) ?? clone
    return { model: clone, panel: new THREE.Box3().setFromObject(mesh) }
  }, [scene])
  const size = useMemo(() => panel.getSize(new THREE.Vector3()), [panel])
  const center = useMemo(() => panel.getCenter(new THREE.Vector3()), [panel])
  const width = size.x * (1 - 2 * FRAME_X)
  const height = size.y * (1 - 2 * FRAME_Y)
  const notes = useMemo(() => makeNotesTexture(width / height), [width, height])
  useEffect(() => () => notes.dispose(), [notes])

  useEffect(() => {
    // Les obstacles sont alignés sur les axes : le tableau, de biais, est
    // suivi par une rangée de petits carrés
    const ids = Array.from({ length: COLLIDER_STEPS }, (_, i) => {
      const along = ((i + 0.5) / COLLIDER_STEPS - 0.5) * 2 * HALF_WIDTH
      const x = X + Math.cos(YAW) * along
      const z = Z - Math.sin(YAW) * along
      const id = `minus1-whiteboard-${i}`
      setCollider(id, { minX: x - 0.22, maxX: x + 0.22, minZ: z - 0.22, maxZ: z + 0.22, topY: FLOOR_Y + HEIGHT, blocksCamera: false })
      return id
    })
    return () => ids.forEach(removeCollider)
  }, [])

  useEffect(
    () =>
      registerInteractable({
        id: 'minus1-whiteboard',
        x: X,
        z: Z,
        maxDistance: 2.4,
        label: 'Consulter le tableau',
        onInteract: () => openBoard(-1),
      }),
    [],
  )

  return (
    <group position={[X, FLOOR_Y, Z]} rotation={[0, YAW, 0]}>
      <primitive object={model} />
      <mesh position={[center.x, center.y, panel.min.z - 0.004]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[width, height]} />
        <meshLambertMaterial map={notes} transparent depthWrite={false} />
      </mesh>
    </group>
  )
}

export function Minus1Whiteboard() {
  return (
    <ModelBoundary name={MODEL_PATH}>
      <Whiteboard />
    </ModelBoundary>
  )
}
