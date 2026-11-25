import * as THREE from 'three'
import { FRAME_INSET } from './photoConfig'

// Un objet du décor qu'une photo peut "contenir". Chaque exemplaire a son
// propre instanceId (un panneau stop parmi trois, par exemple) : il faudra
// photographier trois panneaux différents, pas trois fois le même.
export type Detectable = {
  instanceId: string
  objectiveId: string // l'objectif du tableau auquel cet exemplaire correspond
  center: THREE.Vector3
  radius: number // rayon d'une sphère englobant l'objet
  maxDistance: number // au-delà, l'objet est trop petit pour compter
}

export type DetectedItem = Pick<Detectable, 'instanceId' | 'objectiveId'>

const detectables = new Map<string, Detectable>()

// Retourne la fonction de désenregistrement, pratique pour un useEffect.
export function registerDetectable(detectable: Detectable) {
  detectables.set(detectable.instanceId, detectable)
  return () => {
    detectables.delete(detectable.instanceId)
  }
}

// Objets réutilisés à chaque appel plutôt que recréés
const raycaster = new THREE.Raycaster()
const cameraPosition = new THREE.Vector3()
const direction = new THREE.Vector3()
const projected = new THREE.Vector3()

// Liste les objets qui apparaissent dans la photo : dans le cadre du viseur,
// assez proches, et visibles (aucun mur ni porte entre la caméra et eux).
// À appeler juste après le rendu de la photo, pour que la caméra soit dans
// exactement la position que montre l'image.
export function detectInPhoto(camera: THREE.Camera, scene: THREE.Scene): DetectedItem[] {
  camera.updateMatrixWorld()
  camera.getWorldPosition(cameraPosition)

  // Seuls les objets visibles et opaques peuvent cacher quelque chose : ni le
  // modèle du joueur, masqué pendant le viseur, ni l'eau, une vitre ou la
  // vapeur, à travers lesquelles on voit.
  const blockers: THREE.Object3D[] = []
  scene.traverseVisible((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (materials.every((material) => !material.transparent)) blockers.push(object)
  })

  // Le cadre du viseur en coordonnées normalisées de l'écran (-1 à +1)
  const limitX = 1 - (2 * FRAME_INSET.x) / 100
  const limitY = 1 - (2 * FRAME_INSET.y) / 100

  const detected: DetectedItem[] = []

  detectables.forEach((detectable) => {
    direction.copy(detectable.center).sub(cameraPosition)
    const distance = direction.length()
    if (distance > detectable.maxDistance) return

    // Un z projeté supérieur à 1 signifie derrière la caméra ou trop loin
    projected.copy(detectable.center).project(camera)
    if (projected.z > 1 || Math.abs(projected.x) > limitX || Math.abs(projected.y) > limitY) return

    // On s'arrête juste avant l'objet lui-même : ce qu'on cherche, c'est un
    // obstacle *devant* lui.
    raycaster.set(cameraPosition, direction.normalize())
    raycaster.far = Math.max(0, distance - detectable.radius * 1.1)
    if (raycaster.intersectObjects(blockers, false).length > 0) return

    detected.push({ instanceId: detectable.instanceId, objectiveId: detectable.objectiveId })
  })

  return detected
}
