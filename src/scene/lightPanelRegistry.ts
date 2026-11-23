import * as THREE from 'three'

// Une dalle lumineuse allumée du plafond, vue du côté de l'éclairage :
// l'endroit d'où partirait sa lumière, et si elle clignote. Les dalles
// éteintes n'éclairent rien, elles ne sont donc jamais enregistrées ici.
export type LightSource = {
  position: THREE.Vector3
  flicker: boolean
  // Éclat actuel de la dalle, de 0 (sans vraie lumière) à 1 : écrit à
  // chaque image par CeilingLightPool (même valeur que l'intensité de la
  // lumière qu'il lui a attribuée), lu par CeilingGrid pour la couleur de
  // la dalle. Une dalle loin du joueur n'a pas de lumière : elle ne brille
  // pas non plus, au lieu de percer le brouillard.
  glow: number
  // Alimentation de 0 (coupée) à 1, pilotée par le gameplay (néons de
  // l'énigme 8). Peut dépasser 1 pour une lumière plus forte que la normale
  // (néon du jumpscare). Une source coupée est ignorée par le pool : sa vraie
  // lumière part éclairer une autre dalle, et la dalle reste éteinte. Rien
  // n'est ajouté ni retiré de la scène : pas de recompilation de shader.
  power: number
  // Portée relative de la lumière (1 = plafond des backrooms, à ROOM_HEIGHT
  // du sol). Sous un plafond plus haut, la lumière doit porter plus loin
  // pour atteindre le sol : sa portée est multipliée par `reach` et son
  // intensité par reach² (atténuation en 1/d²), ce qui donne au sol le même
  // éclairement que dans une salle normale. Absent = 1.
  reach?: number
  // Couleur de la lumière (lampes à incandescence jaunâtres du niveau -2) ;
  // absente = couleur des néons du plafond. Simple valeur envoyée au
  // shader : aucune recompilation.
  color?: THREE.Color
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
