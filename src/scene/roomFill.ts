import * as THREE from 'three'

// LUMIÈRE DE LA PIÈCE sur un objet posé dedans. Les lampes du plafond
// n'éclairent qu'une face ; le reste d'un objet sortirait presque noir. La
// carte de reflets du jeu (getEnvironmentMap) l'éclaircit, mais elle est
// blanche : dans une salle jaune, l'objet paraît gris, comme éclairé à part.
// On ajoute donc à la matière sa propre couleur, teintée comme la lumière de
// la salle (émission = texture × teinte) : c'est une lumière d'ambiance propre
// à l'objet, sans voile gris.
//
// Les métaux ne montrent que ce qu'ils reflètent, or il n'y a rien à refléter :
// on les rend moins métalliques, sinon ils restent noirs.

const MAX_METALNESS = 0.3

export function addRoomFill(material: THREE.MeshStandardMaterial, tint: string) {
  material.envMap = null
  material.metalness = Math.min(material.metalness, MAX_METALNESS)
  // Un verre n'a pas d'épaisseur à éclairer
  if (material.transparent) return
  material.emissiveMap = material.map
  material.emissive.set(tint)
  if (!material.map) material.emissive.multiply(material.color)
  material.emissiveIntensity = 0
}
