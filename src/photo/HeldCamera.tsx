import { forwardRef, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import type * as THREE from 'three'
import { HELD_CAMERA_PATH } from './heldCameraPose'

// Modèle 3D de l'appareil photo tenu par le personnage. À placer dans le
// même groupe que le modèle du personnage (CharacterModel, RemotePlayer,
// planche d'aperçu) ; il est déplacé à chaque image par updateHeldCamera
// (heldCameraPose.ts).
export const HeldCameraMesh = forwardRef<THREE.Group>(function HeldCameraMesh(_, ref) {
  const { scene } = useGLTF(HELD_CAMERA_PATH)
  // Une copie par personnage (joueur local, joueur distant) ; géométrie et
  // matériaux restent partagés
  const copy = useMemo(() => scene.clone(), [scene])
  return (
    <group ref={ref} position={[0, -50, 0]}>
      <primitive object={copy} />
    </group>
  )
})

useGLTF.preload(HELD_CAMERA_PATH)
