import { useEffect, useMemo, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { CODE_LENGTH, CODE_PART_RANGE, getElevatorCode, subscribeElevatorCode, type CodePart } from './elevatorCode'

// Écran mural d'une salle de code (énigme 5). Éteint ("_ _ _ _" en rouge
// sombre) tant que le casse-tête n'est pas résolu, puis affiche en vert les
// deux caractères de sa partie ; les deux autres restent masqués (■) pour
// qu'on sache où va chaque moitié dans le code de l'ascenseur. C'est cet
// écran que les joueurs photographient.
//
// Texte dessiné dans un canvas (pas de police à télécharger), affiché sur un
// MeshBasicMaterial : lisible même dans la pénombre, insensible aux
// lumières.

const SCREEN_WIDTH = 1.2
const SCREEN_HEIGHT = 0.5
const BEZEL = 0.06
const DEPTH = 0.06

const bezelMaterial = new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.5, metalness: 0.4 })

function drawScreen(canvas: HTMLCanvasElement, code: string, part: CodePart, revealed: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#050805'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 150px monospace'
  const [from, to] = CODE_PART_RANGE[part]
  const slotWidth = canvas.width / CODE_LENGTH
  for (let i = 0; i < CODE_LENGTH; i++) {
    const ours = i >= from && i < to
    let text = '■'
    let color = '#1f3a24'
    if (!revealed) {
      text = '_'
      color = '#5a1410'
    } else if (ours) {
      text = code[i]
      color = '#6dff8a'
    }
    ctx.fillStyle = color
    ctx.fillText(text, slotWidth * (i + 0.5), canvas.height / 2 + 8)
  }
}

type CodeScreenProps = {
  part: CodePart
  position: [number, number, number]
  // Rotation autour de Y : 0 = écran tourné vers +Z
  yaw: number
  revealed: boolean
}

export function CodeScreen({ part, position, yaw, revealed }: CodeScreenProps) {
  const code = useSyncExternalStore(subscribeElevatorCode, getElevatorCode)

  // Texture redessinée (recréée) seulement quand le texte change : deux ou
  // trois fois par partie
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = 320
    drawScreen(canvas, code, part, revealed)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }, [code, part, revealed])
  useEffect(() => () => texture.dispose(), [texture])

  return (
    <group position={position} rotation={[0, yaw, 0]}>
      {/* Boîtier collé au mur, l'écran sur sa face avant */}
      <mesh position={[0, 0, DEPTH / 2]} material={bezelMaterial}>
        <boxGeometry args={[SCREEN_WIDTH + BEZEL * 2, SCREEN_HEIGHT + BEZEL * 2, DEPTH]} />
      </mesh>
      <mesh position={[0, 0, DEPTH + 0.002]}>
        <planeGeometry args={[SCREEN_WIDTH, SCREEN_HEIGHT]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
}
