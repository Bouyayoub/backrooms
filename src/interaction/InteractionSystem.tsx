import { useFrame } from '@react-three/fiber'
import { getLookState } from '../input/lookInput'
import { playerPosition } from '../player/playerState'
import { isGalleryOpen, isViewfinderOpen } from '../photo/photoState'
import { isBoardOpen } from '../board/boardState'
import { isPhoneMenuOpen } from '../network/phoneState'
import { isKeypadOpen } from '../gameplay/elevatorState'
import { isPlayerDead } from '../death/deathState'
import {
  forEachInteractable,
  setFocusedInteractable,
  type Interactable,
} from './interactionState'

// Demi-angle du cône de vision : l'objet doit être à moins de 40° de la
// direction dans laquelle le joueur est tourné.
const COS_VIEW_HALF_ANGLE = Math.cos((40 * Math.PI) / 180)

// Détermine chaque frame quel objet est "visé" : à portée ET devant le joueur.
// Rend null, c'est un composant purement logique (il vit dans le Canvas pour
// accéder à useFrame).
export function InteractionSystem() {
  useFrame(() => {
    // Viseur, galerie, tableau, téléphone ou clavier de l'ascenseur ouverts :
    // pas d'interaction avec le décor
    if (isViewfinderOpen() || isGalleryOpen() || isBoardOpen() || isPhoneMenuOpen() || isKeypadOpen() || isPlayerDead()) {
      setFocusedInteractable(null)
      return
    }

    // Direction dans laquelle le joueur est tourné (l'avant est -Z à yaw = 0)
    const { yaw } = getLookState()
    const forwardX = -Math.sin(yaw)
    const forwardZ = -Math.cos(yaw)

    let best: Interactable | null = null
    let bestDistance = Infinity

    forEachInteractable((interactable) => {
      // Dalle sous les pieds : prioritaire sur tout objet simplement visé
      const area = interactable.area
      if (area) {
        const inside =
          playerPosition.x >= area.minX &&
          playerPosition.x <= area.maxX &&
          playerPosition.z >= area.minZ &&
          playerPosition.z <= area.maxZ
        if (inside) {
          best = interactable
          bestDistance = 0
        }
        return
      }

      const dx = interactable.x - playerPosition.x
      const dz = interactable.z - playerPosition.z
      const distance = Math.hypot(dx, dz)
      if (distance > interactable.maxDistance || distance >= bestDistance) return

      // Produit scalaire des deux directions normalisées = cosinus de l'angle
      if (distance > 0.001) {
        const alignment = (dx * forwardX + dz * forwardZ) / distance
        if (alignment < COS_VIEW_HALF_ANGLE) return
      }

      best = interactable
      bestDistance = distance
    })

    setFocusedInteractable(best)
  })

  return null
}
