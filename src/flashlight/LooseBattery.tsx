import * as THREE from 'three'

// UNE GROSSE PILE RONDE (type LR20), faite en code : corps noir, bande
// cuivrée, plot métallique. Couchée avec rotation={[0, angle, Math.PI / 2]}.
// Sert au carton du hub du -2 et aux piles du labyrinthe.

const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#1c1c1e', roughness: 0.4, metalness: 0.3 })
const bandMaterial = new THREE.MeshStandardMaterial({ color: '#c9862a', roughness: 0.35, metalness: 0.6 })
const tipMaterial = new THREE.MeshStandardMaterial({ color: '#b8b8b0', roughness: 0.25, metalness: 0.9 })
export const BATTERY_RADIUS = 0.017
export const BATTERY_LENGTH = 0.06

export function LooseBattery(props: { position: [number, number, number]; rotation?: [number, number, number] }) {
  return (
    <group {...props}>
      <mesh material={bodyMaterial} castShadow>
        <cylinderGeometry args={[BATTERY_RADIUS, BATTERY_RADIUS, BATTERY_LENGTH * 0.62, 16]} />
      </mesh>
      <mesh position={[0, BATTERY_LENGTH * 0.4, 0]} material={bandMaterial} castShadow>
        <cylinderGeometry args={[BATTERY_RADIUS, BATTERY_RADIUS, BATTERY_LENGTH * 0.2, 16]} />
      </mesh>
      <mesh position={[0, BATTERY_LENGTH * 0.53, 0]} material={tipMaterial}>
        <cylinderGeometry args={[BATTERY_RADIUS * 0.35, BATTERY_RADIUS * 0.35, 0.006, 10]} />
      </mesh>
    </group>
  )
}
