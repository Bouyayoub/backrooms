import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { ModelBoundary } from '../scene/ModelBoundary'

const MODEL_PATH = '/models/props/industrial_button.glb'

// Taille du boîtier (sa plus grande dimension), en mètres
const BUTTON_SIZE = 0.18
// Le bouton rouge s'illumine quand il est tenu : on règle l'émission de sa
// propre copie de matériau (une simple valeur, pas de recompilation).
const LIT_EMISSIVE = new THREE.Color('#ff2a14')
const LIT_INTENSITY = 1.6

type IndustrialButtonProps = {
  position: [number, number, number]
  // Le modèle est posé "à plat" (bouton vers le haut, +Y). Pour un bouton
  // mural, le tourner pour que +Y pointe vers la salle.
  rotation?: [number, number, number]
  // Lu à chaque frame : le bouton est-il tenu (par n'importe qui) ?
  isHeld: () => boolean
}

function IndustrialButtonModel({ isHeld }: Pick<IndustrialButtonProps, 'isHeld'>) {
  const { scene } = useGLTF(MODEL_PATH)
  const buttonMaterial = useRef<THREE.MeshStandardMaterial | null>(null)

  // Copie du modèle remise à la bonne taille, centrée, base à y = 0 (comme
  // TelephoneBooth), avec une copie du matériau du bouton rouge propre à
  // cette instance : chaque bouton s'allume indépendamment des autres.
  const { model, material } = useMemo(() => {
    const clone = scene.clone(true)
    const box = new THREE.Box3().setFromObject(clone)
    const size = box.getSize(new THREE.Vector3())
    clone.scale.setScalar(BUTTON_SIZE / Math.max(size.x, size.y, size.z))
    const scaledBox = new THREE.Box3().setFromObject(clone)
    const center = scaledBox.getCenter(new THREE.Vector3())
    clone.position.set(-center.x, -scaledBox.min.y, -center.z)

    let material: THREE.MeshStandardMaterial | null = null
    clone.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const source = mesh.material as THREE.MeshStandardMaterial
      if (source.name !== 'Button') return
      material = source.clone()
      material.emissive.copy(LIT_EMISSIVE)
      material.emissiveIntensity = 0
      mesh.material = material
    })
    return { model: clone, material: material as THREE.MeshStandardMaterial | null }
  }, [scene])

  // Gardé dans une ref pour être modifié chaque frame hors du rendu React
  useEffect(() => {
    buttonMaterial.current = material
  }, [material])

  useFrame(() => {
    const current = buttonMaterial.current
    if (current) current.emissiveIntensity = isHeld() ? LIT_INTENSITY : 0
  })

  return <primitive object={model} />
}

// Bouton industriel (modèle "Industrial Button", voir CREDITS.md), réutilisé
// pour tous les boutons du jeu : pupitres, boutons muraux...
export function IndustrialButton({ position, rotation = [0, 0, 0], isHeld }: IndustrialButtonProps) {
  return (
    <group position={position} rotation={rotation}>
      <ModelBoundary name={MODEL_PATH}>
        <IndustrialButtonModel isHeld={isHeld} />
      </ModelBoundary>
    </group>
  )
}
