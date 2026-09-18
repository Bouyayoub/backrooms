import * as THREE from 'three'
import { ROOM_WIDTH, ROOM_HEIGHT, ROOM_DEPTH } from './dimensions'

const wallMaterial = new THREE.MeshStandardMaterial({
  color: '#a19449',
  side: THREE.BackSide,
  roughness: 0.9,
})

const floorMaterial = new THREE.MeshStandardMaterial({
  color: '#9e9352',
  side: THREE.BackSide,
  roughness: 1,
})

// Sert de fond visible dans les interstices entre les dalles de CeilingGrid
const ceilingGroutMaterial = new THREE.MeshStandardMaterial({
  color: new THREE.Color('#93863f').multiplyScalar(0.5),
  side: THREE.BackSide,
  roughness: 0.95,
})

// Ordre attendu par BoxGeometry pour un tableau de matériaux : +x, -x, +y, -y, +z, -z
const materials = [
  wallMaterial,
  wallMaterial,
  ceilingGroutMaterial,
  floorMaterial,
  wallMaterial,
  wallMaterial,
]

export function Room() {
  return (
    <mesh receiveShadow material={materials}>
      <boxGeometry args={[ROOM_WIDTH, ROOM_HEIGHT, ROOM_DEPTH]} />
    </mesh>
  )
}
