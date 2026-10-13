// Registre générique d'obstacles solides (murs, portes fermées...). Pensé
// pour être réutilisé par les futures épreuves, pas seulement celle-ci.
export type BoxCollider = { minX: number; maxX: number; minZ: number; maxZ: number }

// Bloquent en permanence, quelle que soit la posture du joueur.
const colliders = new Map<string, BoxCollider>()

// Obstacles en hauteur (linteau, plafond bas d'un conduit) : ils ne bloquent
// que si la tête du joueur dépasse leur bas (minY). On passe sous un linteau
// debout, mais pas en sautant ; on n'entre dans un conduit qu'accroupi.
// minY sert aussi au second mécanisme ci-dessous (clampHeadHeight), pour le
// cas où le joueur est déjà dessous (saut sur place, se relever).
export type OverheadCollider = BoxCollider & { minY: number }
const overheadColliders = new Map<string, OverheadCollider>()

export function setCollider(id: string, box: BoxCollider) {
  colliders.set(id, box)
}

// Debug uniquement (voir PerfMonitor) : une croissance continue indiquerait
// une fuite (un collider enregistré sans jamais être retiré).
export function getColliderCounts() {
  return { colliders: colliders.size, overheadColliders: overheadColliders.size }
}

export function removeCollider(id: string) {
  colliders.delete(id)
}

export function setOverheadCollider(id: string, box: OverheadCollider) {
  overheadColliders.set(id, box)
}

export function removeOverheadCollider(id: string) {
  overheadColliders.delete(id)
}

function clampValue(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

// Le joueur est traité comme un cercle (position + rayon). Pour chaque
// obstacle, on trouve le point de l'obstacle le plus proche du joueur ; s'il
// est plus proche que le rayon, on repousse le joueur le long de cet axe.
export function resolveCollisions(
  x: number,
  z: number,
  radius: number,
  // Hauteur (monde) du sommet de la tête du joueur
  headY: number,
): { x: number; z: number } {
  let resultX = x
  let resultZ = z

  const pushOut = (box: BoxCollider, pushFromInside: boolean) => {
    const closestX = clampValue(resultX, box.minX, box.maxX)
    const closestZ = clampValue(resultZ, box.minZ, box.maxZ)
    const dx = resultX - closestX
    const dz = resultZ - closestZ
    const distSq = dx * dx + dz * dz
    if (distSq >= radius * radius) return

    // Centre du joueur DANS l'obstacle (ex: une porte qui se referme sur
    // lui) : pas de direction de poussée possible depuis le point le plus
    // proche, on le sort par le côté le plus proche à la place. Pas pour un
    // linteau : un saut sur place dessous est géré par clampHeadHeight.
    if (distSq === 0) {
      if (!pushFromInside) return
      const exits = [
        { dist: resultX - box.minX, x: box.minX - radius, z: resultZ },
        { dist: box.maxX - resultX, x: box.maxX + radius, z: resultZ },
        { dist: resultZ - box.minZ, x: resultX, z: box.minZ - radius },
        { dist: box.maxZ - resultZ, x: resultX, z: box.maxZ + radius },
      ]
      const nearest = exits.reduce((a, b) => (b.dist < a.dist ? b : a))
      resultX = nearest.x
      resultZ = nearest.z
      return
    }

    const dist = Math.sqrt(distSq)
    const push = (radius - dist) / dist
    resultX += dx * push
    resultZ += dz * push
  }

  colliders.forEach((box) => pushOut(box, true))
  overheadColliders.forEach((box) => {
    if (headY > box.minY) pushOut(box, false)
  })

  return { x: resultX, z: resultZ }
}

// Complète resolveCollisions pour le cas où le joueur est déjà pile centré
// dans l'obstacle (poussée horizontale nulle par définition) : on plafonne
// la hauteur de tête à la place, pour un saut sur place sous un linteau.
export function clampHeadHeight(x: number, z: number, radius: number, headY: number): number {
  let maxHeadY = Infinity

  overheadColliders.forEach((box) => {
    const closestX = clampValue(x, box.minX, box.maxX)
    const closestZ = clampValue(z, box.minZ, box.maxZ)
    const dx = x - closestX
    const dz = z - closestZ
    if (dx * dx + dz * dz > radius * radius) return
    maxHeadY = Math.min(maxHeadY, box.minY)
  })

  return Math.min(headY, maxHeadY)
}
