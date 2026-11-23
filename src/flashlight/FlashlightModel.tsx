import { forwardRef, useEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { FLASHLIGHT_PATH } from './flashlightConfig'

// Modèle de la lampe torche, recentré : l'origine est au milieu de la
// vitre, le faisceau part vers +Z, le manche s'étend vers -Z. Ainsi le
// même modèle sert dans l'armoire (posé) et sur la poitrine du personnage
// (orienté vers où il regarde).
//
// Dans le fichier d'origine, la lampe est penchée par plusieurs nœuds
// imbriqués ; on ne garde que son maillage (Object_4), dans son propre
// repère : axe de la lampe = Z, vitre (le bout le plus large) en z = -1443,
// culot en z ≈ 0, unités 1/11 000 de mètre (≈ 13 cm de long).
const MESH_NODE = 'Object_4'
const SOURCE_SCALE = 0.0000901153835
const LENS_Z = -1443.65
// Taille réelle (13 cm) un peu agrandie : les gants du personnage sont épais
export const FLASHLIGHT_SCALE = 1.5
// Longueur et rayon de la tête, une fois à l'échelle (pour la poser)
export const FLASHLIGHT_LENGTH = 1443.65 * SOURCE_SCALE * FLASHLIGHT_SCALE
export const FLASHLIGHT_RADIUS = 169 * SOURCE_SCALE * FLASHLIGHT_SCALE

// `onMaterial` : reçoit le matériau de cette copie (éclat de la vitre réglé
// par l'appelant via emissiveIntensity : 0 = éteinte)
type Props = {
  onMaterial?: (material: THREE.MeshStandardMaterial) => void
  position?: [number, number, number]
  rotation?: [number, number, number]
}

export const FlashlightMesh = forwardRef<THREE.Group, Props>(function FlashlightMesh(
  { onMaterial, position, rotation },
  ref,
) {
  const { scene } = useGLTF(FLASHLIGHT_PATH)
  const { mesh, material } = useMemo(() => {
    const source = scene.getObjectByName(MESH_NODE) as THREE.Mesh | undefined
    if (!source) return { mesh: new THREE.Group(), material: null }
    // Une copie du matériau par lampe (l'éclat de la vitre varie)
    const material = (source.material as THREE.MeshStandardMaterial).clone()
    // Exporté en « transparent » par Sketchfab alors qu'il est opaque : en
    // transparent il serait mal trié (il disparaissait derrière la vitre)
    material.transparent = false
    material.depthWrite = true
    material.side = THREE.FrontSide
    material.emissiveIntensity = 0
    const mesh = new THREE.Mesh(source.geometry, material)
    mesh.castShadow = true
    // Vitre vers +Z : demi-tour autour de Y, puis la vitre ramenée à l'origine
    mesh.rotation.y = Math.PI
    const scale = SOURCE_SCALE * FLASHLIGHT_SCALE
    mesh.scale.setScalar(scale)
    mesh.position.z = LENS_Z * scale
    return { mesh, material }
  }, [scene])

  useEffect(() => {
    if (material) onMaterial?.(material)
    return () => material?.dispose()
  }, [material, onMaterial])

  return (
    <group ref={ref} position={position} rotation={rotation}>
      <primitive object={mesh} />
    </group>
  )
})

useGLTF.preload(FLASHLIGHT_PATH)
