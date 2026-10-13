import * as THREE from 'three'

// Une dalle lumineuse allumée du plafond, vue du côté de l'éclairage :
// l'endroit d'où partirait sa lumière, et si elle clignote. Les dalles
// éteintes n'éclairent rien, elles ne sont donc jamais enregistrées ici.
export type LightSource = {
  position: THREE.Vector3
  flicker: boolean
}

// Toutes les sources de lumière de la carte, toutes salles confondues.
// Chaque CeilingGrid y inscrit les siennes ; CeilingLightPool vient ensuite
// y choisir, à chaque image, celles qui méritent une vraie lumière.
const sources = new Set<LightSource>()

// Renvoie la fonction de désinscription, à appeler au démontage (même
// convention que les colliders ou registerDetectable).
export function registerLightSources(list: LightSource[]) {
  list.forEach((source) => sources.add(source))
  return () => list.forEach((source) => sources.delete(source))
}

export function getLightSources(): ReadonlySet<LightSource> {
  return sources
}
