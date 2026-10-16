import * as THREE from 'three'

// Filtrage anisotrope : améliore nettement la netteté et la stabilité d'une
// texture répétée vue en perspective lointaine (un sol ou un plafond qui
// s'étire vers l'horizon), le cas précis où le GPU souffre le plus sans ce
// réglage. 4 est un bon compromis qualité/coût sur mobile milieu de gamme ;
// Three.js ne l'active jamais par défaut (anisotropy = 1, désactivé).
const ANISOTROPY = 4

// Clone une texture mise en cache par useTexture (sinon on modifierait
// l'original partagé par toute l'app) et la configure pour un motif répété
// (papier peint, moquette, liège...) à la bonne échelle.
// `colorSpace` : SRGB pour une image de couleur, NoColorSpace pour une carte
// de données (relief, rugosité, métallisation), lue telle quelle.
export function tileTexture(
  source: THREE.Texture,
  repeatX: number,
  repeatY: number,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
) {
  const texture = source.clone()
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeatX, repeatY)
  texture.colorSpace = colorSpace
  texture.anisotropy = ANISOTROPY
  texture.needsUpdate = true
  return texture
}
