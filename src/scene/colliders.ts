// Registre générique d'obstacles solides (murs, portes fermées...). Pensé
// pour être réutilisé par les futures épreuves, pas seulement celle-ci.
export type BoxCollider = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  // Pour la caméra seulement (voir castCameraRay) : hauteur du sommet d'un
  // obstacle bas (pupitre, poteau...). Absent = jusqu'au plafond.
  topY?: number
  // false : ignoré par la caméra (ex: l'autre joueur).
  blocksCamera?: boolean
}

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

// --- Caméra -----------------------------------------------------------------
// La caméra troisième personne ne doit jamais passer derrière un mur : on
// lance un rayon de la tête du joueur vers la position voulue de la caméra,
// et on l'arrête au premier obstacle. Plutôt que de tester toutes les
// surfaces 3D de la scène (coûteux), on réutilise ce registre : chaque
// collider devient une boîte 3D (du sol à topY ou au plafond ; un obstacle
// en hauteur, de minY au plafond).

type Point3 = { x: number; y: number; z: number }

// Intersection rayon / boîte (méthode des "slabs") : renvoie la fraction t
// (0 à 1) du segment origin→target où il entre dans la boîte, ou Infinity.
// Une boîte qui contient déjà l'origine est ignorée : on ne doit pas
// bloquer la caméra contre un obstacle dans lequel la tête se trouve.
function segmentBoxEntry(
  origin: Point3,
  delta: Point3,
  min: Point3,
  max: Point3,
): number {
  let tEnter = 0
  let tExit = 1
  const axes = ['x', 'y', 'z'] as const
  for (const axis of axes) {
    const o = origin[axis]
    const d = delta[axis]
    if (Math.abs(d) < 1e-9) {
      if (o < min[axis] || o > max[axis]) return Infinity
      continue
    }
    let t1 = (min[axis] - o) / d
    let t2 = (max[axis] - o) / d
    if (t1 > t2) [t1, t2] = [t2, t1]
    tEnter = Math.max(tEnter, t1)
    tExit = Math.min(tExit, t2)
    if (tEnter > tExit) return Infinity
  }
  // tEnter resté à 0 : l'origine est dans la boîte
  return tEnter > 0 ? tEnter : Infinity
}

const rayDelta = { x: 0, y: 0, z: 0 }
const boxMin = { x: 0, y: 0, z: 0 }
const boxMax = { x: 0, y: 0, z: 0 }

// Fraction (0 à 1) du trajet origin→target que la caméra peut parcourir.
// Les obstacles sont grossis de `margin` : la caméra s'arrête un peu avant
// la surface, sinon son plan de rendu le plus proche entamerait le mur.
export function castCameraRay(
  origin: Point3,
  target: Point3,
  margin: number,
  floorY: number,
  ceilingY: number,
): number {
  rayDelta.x = target.x - origin.x
  rayDelta.y = target.y - origin.y
  rayDelta.z = target.z - origin.z
  let fraction = 1

  const test = (box: BoxCollider, bottomY: number, topY: number) => {
    if (box.blocksCamera === false) return
    boxMin.x = box.minX - margin
    boxMin.y = bottomY - margin
    boxMin.z = box.minZ - margin
    boxMax.x = box.maxX + margin
    boxMax.y = topY + margin
    boxMax.z = box.maxZ + margin
    fraction = Math.min(fraction, segmentBoxEntry(origin, rayDelta, boxMin, boxMax))
  }

  colliders.forEach((box) => test(box, floorY, box.topY ?? ceilingY))
  overheadColliders.forEach((box) => test(box, box.minY, ceilingY))

  // Plafond et sol des salles (pas de collider pour eux)
  if (target.y > ceilingY - margin && rayDelta.y > 0) {
    fraction = Math.min(fraction, Math.max(0, (ceilingY - margin - origin.y) / rayDelta.y))
  }
  if (target.y < floorY + margin && rayDelta.y < 0) {
    fraction = Math.min(fraction, Math.max(0, (floorY + margin - origin.y) / rayDelta.y))
  }

  return fraction
}

// Un rectangle (vu de dessus) chevauche-t-il un obstacle (autre que
// `ignoreId`) ? Sert aux objets déplaçables (caisse poussée).
export function boxHitsColliders(box: { minX: number; maxX: number; minZ: number; maxZ: number }, ignoreId: string) {
  for (const [id, other] of colliders) {
    if (id === ignoreId) continue
    if (box.minX < other.maxX && box.maxX > other.minX && box.minZ < other.maxZ && box.maxZ > other.minZ) return true
  }
  return false
}
