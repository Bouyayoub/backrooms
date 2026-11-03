import * as THREE from 'three'

export type FitSize = {
  // Taille voulue (en mètres), dans les axes du modèle lui-même : hauteur
  // (Y) obligatoire ; largeur (X) et profondeur (Z) facultatives, un axe non
  // précisé gardant les proportions d'origine (même échelle que la hauteur).
  height: number
  width?: number
  depth?: number
}

// Même normalisation que TelephoneBooth : on ne connaît ni l'échelle ni
// l'origine d'un modèle téléchargé. Renvoie une copie remise à la taille
// voulue, centrée en X/Z, base à y = 0. Les matériaux restent partagés avec
// l'original (à cloner soi-même pour les modifier par instance).
export function fitModel(scene: THREE.Object3D, { height, width, depth }: FitSize) {
  const clone = scene.clone(true)
  const size = new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3())
  const scaleY = height / size.y
  clone.scale.set(width ? width / size.x : scaleY, scaleY, depth ? depth / size.z : scaleY)

  const box = new THREE.Box3().setFromObject(clone)
  const center = box.getCenter(new THREE.Vector3())
  clone.position.set(-center.x, -box.min.y, -center.z)
  return clone
}
