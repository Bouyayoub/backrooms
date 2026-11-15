import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { FLOOR_Y, ROOM_HEIGHT, WALL_THICKNESS } from './dimensions'
import { setCollider, removeCollider, setOverheadCollider, removeOverheadCollider } from './colliders'
import type { ZoneBounds } from './zoneConfig'
import { BACKROOMS_THEME, type RoomTheme, type SurfaceSkin } from './roomThemes'
import { useSkinMaterial } from './skinMaterial'
import { setFloorHole, removeFloorHole, setCeiling, removeCeiling } from './ground'

// Épaisseur des colliders des murs, posés côté extérieur de la paroi : le
// joueur s'arrête à son rayon de collision de la surface visible.
const WALL_COLLIDER_THICKNESS = 0.3

// MURS ÉPAIS : un mur percé d'un passage ou d'une porte laisse voir sa
// tranche, il doit donc avoir une épaisseur. Sa face est avancée de la
// moitié de WALL_THICKNESS vers l'intérieur de la salle ; la salle voisine
// fait de même de son côté, et les deux forment ensemble un mur de
// WALL_THICKNESS centré sur la frontière. Chaque côté d'une ouverture reçoit
// un "tableau" (le rebord vertical) sur cette demi-épaisseur.
// Un mur sans ouverture reste un simple plan : on n'en voit jamais la
// tranche, inutile de l'épaissir.
const HALF_THICKNESS = WALL_THICKNESS / 2

// Fond visible du plafond (recouvert par le plan texturé de CeilingGrid,
// donc normalement jamais vu)
const ceilingGroutMaterial = new THREE.MeshLambertMaterial({
  color: new THREE.Color('#93863f').multiplyScalar(0.5),
})

export type WallSide = 'minX' | 'maxX' | 'minZ' | 'maxZ'
// Portion de mur laissée vide : de `from` à `to`, le long du mur (en X pour
// les murs minZ/maxZ, en Z pour les murs minX/maxX). Une ouverture qui
// couvre tout le mur remplace l'ancien "capMinZ/capMaxZ = false" (frontière
// fournie par un autre composant : mur secret, mur de la porte...).
// `arch` : passage en arche (poolrooms) ; le haut de l'ouverture est un
// demi-cercle de la largeur du passage, posé à `springHeight` du sol (la
// hauteur où la courbe commence). Le mur au-dessus est dessiné par la salle
// (voir ArchFill). Sans `arch` : ouverture sur toute la hauteur.
export type WallArch = { springHeight: number }
export type WallOpening = { from: number; to: number; arch?: WallArch }
export type WallOpenings = Partial<Record<WallSide, WallOpening[]>>

type WallSegment = { side: WallSide; from: number; to: number; thick: boolean }

// Un tableau d'ouverture : à l'extrémité `at` d'un morceau de mur, tourné
// vers l'ouverture (`towardPositive` = l'ouverture est du côté des valeurs
// croissantes le long du mur).
type Jamb = { side: WallSide; at: number; towardPositive: boolean }

// Les morceaux pleins d'un mur : tout le mur, moins ses ouvertures.
function solidSegments(side: WallSide, start: number, end: number, openings: WallOpening[] = []) {
  const segments: WallSegment[] = []
  // Épais seulement s'il est percé (au moins une ouverture), sinon simple plan
  const thick = openings.length > 0
  let cursor = start
  ;[...openings]
    .sort((a, b) => a.from - b.from)
    .forEach((opening) => {
      if (opening.from > cursor) segments.push({ side, from: cursor, to: opening.from, thick })
      cursor = Math.max(cursor, opening.to)
    })
  if (cursor < end) segments.push({ side, from: cursor, to: end, thick })
  return segments
}

// Les tableaux : une extrémité de morceau qui ne touche pas un coin de la
// salle borde forcément une ouverture.
function segmentJambs(segment: WallSegment, start: number, end: number, openings: WallOpening[] = []): Jamb[] {
  // Les tableaux d'une arche sont plus courts (jusqu'au début de la
  // courbe) : c'est ArchFill qui les dessine
  const bordersArch = (at: number) => openings.some((o) => o.arch && (o.from === at || o.to === at))
  const jambs: Jamb[] = []
  if (segment.from > start && !bordersArch(segment.from)) jambs.push({ side: segment.side, at: segment.from, towardPositive: false })
  if (segment.to < end && !bordersArch(segment.to)) jambs.push({ side: segment.side, at: segment.to, towardPositive: true })
  return jambs
}

// RACCORD DU CARRELAGE / PAPIER PEINT : la texture d'un plan commence à son
// bord u = 0. Pour qu'un mur coupé par une ouverture garde un motif continu
// (et que linteau ou arche au-dessus s'y raccordent), chaque morceau décale
// sa texture de la distance entre le début du mur et ce bord. Selon la
// rotation du plan, u = 0 est au bout `from` ou `to` du morceau :
// minZ (rotation 0) et maxX (-π/2) : u croît avec X / Z, part de `from` ;
// maxZ (π) et minX (π/2) : u croît vers les X / Z décroissants, part de `to`.
export function wallTextureStart(side: WallSide, from: number, to: number, bounds: ZoneBounds) {
  switch (side) {
    case 'minZ':
      return from - bounds.minX
    case 'maxX':
      return from - bounds.minZ
    case 'maxZ':
      return bounds.maxX - to
    case 'minX':
      return bounds.maxZ - to
  }
}

// Décalage de la face vers l'intérieur de la salle (murs épais seulement).
function inset(segment: WallSegment) {
  return segment.thick ? HALF_THICKNESS : 0
}

// Position et orientation d'un morceau de mur. Un plan est visible du côté
// de sa normale (+Z par défaut) : on le tourne pour qu'il regarde
// l'intérieur de la salle.
function segmentTransform(segment: WallSegment, bounds: ZoneBounds, y: number) {
  const middle = (segment.from + segment.to) / 2
  const d = inset(segment)
  switch (segment.side) {
    case 'minZ':
      return { position: [middle, y, bounds.minZ + d] as const, rotationY: 0 }
    case 'maxZ':
      return { position: [middle, y, bounds.maxZ - d] as const, rotationY: Math.PI }
    case 'minX':
      return { position: [bounds.minX + d, y, middle] as const, rotationY: Math.PI / 2 }
    case 'maxX':
      return { position: [bounds.maxX - d, y, middle] as const, rotationY: -Math.PI / 2 }
  }
}

// Le tableau couvre la demi-épaisseur entre la face du mur et la frontière.
// Rotations : un plan regarde +Z par défaut ; π/2 → +X, -π/2 → -X, π → -Z.
function jambTransform(jamb: Jamb, bounds: ZoneBounds, y: number) {
  const q = HALF_THICKNESS / 2
  switch (jamb.side) {
    case 'minZ':
      return { position: [jamb.at, y, bounds.minZ + q] as const, rotationY: jamb.towardPositive ? Math.PI / 2 : -Math.PI / 2 }
    case 'maxZ':
      return { position: [jamb.at, y, bounds.maxZ - q] as const, rotationY: jamb.towardPositive ? Math.PI / 2 : -Math.PI / 2 }
    case 'minX':
      return { position: [bounds.minX + q, y, jamb.at] as const, rotationY: jamb.towardPositive ? 0 : Math.PI }
    case 'maxX':
      return { position: [bounds.maxX - q, y, jamb.at] as const, rotationY: jamb.towardPositive ? 0 : Math.PI }
  }
}

function segmentCollider(segment: WallSegment, bounds: ZoneBounds) {
  const t = WALL_COLLIDER_THICKNESS
  const d = inset(segment)
  switch (segment.side) {
    case 'minZ':
      return { minX: segment.from, maxX: segment.to, minZ: bounds.minZ - t, maxZ: bounds.minZ + d }
    case 'maxZ':
      return { minX: segment.from, maxX: segment.to, minZ: bounds.maxZ - d, maxZ: bounds.maxZ + t }
    case 'minX':
      return { minX: bounds.minX - t, maxX: bounds.minX + d, minZ: segment.from, maxZ: segment.to }
    case 'maxX':
      return { minX: bounds.maxX - d, maxX: bounds.maxX + t, minZ: segment.from, maxZ: segment.to }
  }
}

type Spot = { x: number; z: number }

// ARCHE : le morceau de mur au-dessus d'un passage en arche, sur la
// demi-épaisseur de mur de cette salle (la salle voisine dessine l'autre
// moitié, avec son propre habillage). Une forme 2D (rectangle jusqu'au
// plafond, moins le demi-cercle du passage) extrudée sur HALF_THICKNESS.
const ARCH_CURVE_SEGMENTS = 24
// Dépasse très légèrement du plafond pour ne pas lui être coplanaire
const ARCH_TOP_MARGIN = 0.05

function buildArchGeometry(width: number, springHeight: number, roomHeight: number) {
  const radius = width / 2
  const top = roomHeight + ARCH_TOP_MARGIN
  // Repère de la forme : x le long du mur (0 = début de l'ouverture),
  // y = hauteur au-dessus du sol. Les coordonnées de texture d'une
  // extrusion sont ces positions, en mètres (voir le matériau, répété
  // tous les tileSize mètres)
  const shape = new THREE.Shape()
  shape.moveTo(0, springHeight)
  shape.lineTo(0, top)
  shape.lineTo(width, top)
  shape.lineTo(width, springHeight)
  shape.absarc(radius, springHeight, radius, 0, Math.PI, false)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: HALF_THICKNESS,
    bevelEnabled: false,
    curveSegments: ARCH_CURVE_SEGMENTS,
  })
  // Centré sur l'ouverture, posé sur le sol (les UV ne bougent pas)
  geometry.translate(-radius, FLOOR_Y, 0)
  return geometry
}

// L'extrusion part de la frontière (z local 0) vers l'intérieur de la salle
// (z local +) : même orientation que les murs, mais posée sur la frontière.
function archTransform(side: WallSide, opening: WallOpening, bounds: ZoneBounds) {
  const middle = (opening.from + opening.to) / 2
  switch (side) {
    case 'minZ':
      return { position: [middle, 0, bounds.minZ] as const, rotationY: 0 }
    case 'maxZ':
      return { position: [middle, 0, bounds.maxZ] as const, rotationY: Math.PI }
    case 'minX':
      return { position: [bounds.minX, 0, middle] as const, rotationY: Math.PI / 2 }
    case 'maxX':
      return { position: [bounds.maxX, 0, middle] as const, rotationY: -Math.PI / 2 }
  }
}

// Obstacle en hauteur sous l'arche (sur la demi-épaisseur de cette salle) :
// on passe dessous debout, la tête ne traverse pas la courbe en sautant
// près des bords. Bas de l'obstacle à mi-hauteur de la courbe.
function archOverheadCollider(side: WallSide, opening: WallOpening, bounds: ZoneBounds, minY: number) {
  const { from, to } = opening
  switch (side) {
    case 'minZ':
      return { minX: from, maxX: to, minZ: bounds.minZ, maxZ: bounds.minZ + HALF_THICKNESS, minY }
    case 'maxZ':
      return { minX: from, maxX: to, minZ: bounds.maxZ - HALF_THICKNESS, maxZ: bounds.maxZ, minY }
    case 'minX':
      return { minX: bounds.minX, maxX: bounds.minX + HALF_THICKNESS, minZ: from, maxZ: to, minY }
    case 'maxX':
      return { minX: bounds.maxX - HALF_THICKNESS, maxX: bounds.maxX, minZ: from, maxZ: to, minY }
  }
}

function ArchFill({
  id,
  side,
  opening,
  arch,
  bounds,
  skin,
  roomCenter,
  roomHeight,
}: {
  id: string
  side: WallSide
  opening: WallOpening
  arch: WallArch
  bounds: ZoneBounds
  skin: SurfaceSkin
  roomCenter: Spot
  roomHeight: number
}) {
  const width = opening.to - opening.from
  const geometry = useMemo(
    () => buildArchGeometry(width, arch.springHeight, roomHeight),
    [width, arch.springHeight, roomHeight],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  // UV en mètres : une "surface" de 1 × 1 donne la répétition par mètre.
  // Le bord x = 0 de la forme tombe, une fois tourné, au bout du passage
  // où le mur a son u = 0 : même raccord que les morceaux de mur.
  const archMaterial = useSkinMaterial(skin, 1, 1, roomCenter, undefined, {
    u: wallTextureStart(side, opening.from, opening.to, bounds),
    v: 0,
  })
  const jambMaterial = useSkinMaterial(skin, HALF_THICKNESS, arch.springHeight, roomCenter)

  useEffect(() => {
    const colliderId = `${id}-arch-${side}-${opening.from}`
    setOverheadCollider(colliderId, archOverheadCollider(side, opening, bounds, FLOOR_Y + arch.springHeight + width / 4))
    return () => removeOverheadCollider(colliderId)
  }, [id, side, opening, bounds, arch.springHeight, width])

  const { position, rotationY } = archTransform(side, opening, bounds)
  const jambY = FLOOR_Y + arch.springHeight / 2
  const jambs: Jamb[] = [
    { side, at: opening.from, towardPositive: true },
    { side, at: opening.to, towardPositive: false },
  ]
  return (
    <>
      <mesh geometry={geometry} material={archMaterial} position={position} rotation={[0, rotationY, 0]} receiveShadow />
      {jambs.map((jamb) => {
        const t = jambTransform(jamb, bounds, jambY)
        return (
          <mesh key={jamb.at} position={t.position} rotation={[0, t.rotationY, 0]} material={jambMaterial} receiveShadow>
            <planeGeometry args={[HALF_THICKNESS, arch.springHeight]} />
          </mesh>
        )
      })}
    </>
  )
}

const NO_HOLES: ZoneBounds[] = []

// Sol de la salle, percé des trous demandés (bassins). Sans trou : un simple
// plan. Avec : une forme (Shape) à trous, dans le repère du plan avant sa
// rotation (x local = x monde, y local = -z monde, origine au centre). Ses
// coordonnées de texture sont recalculées comme celles d'un plan (0 à 1 sur
// toute la salle), pour que le carrelage garde la même échelle et le même
// calage qu'un sol sans trou.
function buildFloorGeometry(bounds: ZoneBounds, holes: ZoneBounds[]) {
  const width = bounds.maxX - bounds.minX
  const depth = bounds.maxZ - bounds.minZ
  if (holes.length === 0) return new THREE.PlaneGeometry(width, depth)

  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerZ = (bounds.minZ + bounds.maxZ) / 2
  const rectangle = (path: THREE.Path, minX: number, maxX: number, minY: number, maxY: number) => {
    path.moveTo(minX, minY)
    path.lineTo(maxX, minY)
    path.lineTo(maxX, maxY)
    path.lineTo(minX, maxY)
    path.closePath()
  }
  const shape = new THREE.Shape()
  rectangle(shape, -width / 2, width / 2, -depth / 2, depth / 2)
  holes.forEach((hole) => {
    const path = new THREE.Path()
    rectangle(path, hole.minX - centerX, hole.maxX - centerX, centerZ - hole.maxZ, centerZ - hole.minZ)
    shape.holes.push(path)
  })

  const geometry = new THREE.ShapeGeometry(shape)
  const positions = geometry.attributes.position
  const uvs = geometry.attributes.uv
  for (let i = 0; i < positions.count; i++) {
    uvs.setXY(i, positions.getX(i) / width + 0.5, positions.getY(i) / depth + 0.5)
  }
  uvs.needsUpdate = true
  return geometry
}

function WallSegmentMesh({
  segment,
  bounds,
  skin,
  roomCenter,
  height,
}: {
  segment: WallSegment
  bounds: ZoneBounds
  skin: SurfaceSkin
  roomCenter: Spot
  height: number
}) {
  const length = segment.to - segment.from
  // Chaque morceau a sa propre répétition de texture, calée sur sa longueur,
  // pour que le papier peint garde la même échelle partout.
  const textureStart = wallTextureStart(segment.side, segment.from, segment.to, bounds)
  const material = useSkinMaterial(skin, length, height, roomCenter, undefined, { u: textureStart, v: 0 })
  const { position, rotationY } = segmentTransform(segment, bounds, FLOOR_Y + height / 2)

  return (
    <mesh position={position} rotation={[0, rotationY, 0]} material={material} receiveShadow>
      <planeGeometry args={[length, height]} />
    </mesh>
  )
}

type RoomShellProps = {
  // Identifiant unique, préfixe des colliders de ses murs.
  id: string
  bounds: ZoneBounds
  openings?: WallOpenings
  // Habillage (textures des murs et du sol) ; les backrooms par défaut
  theme?: RoomTheme
  // Hauteur sous plafond : le sol reste à FLOOR_Y, seul le plafond monte.
  // ROOM_HEIGHT par défaut (backrooms).
  height?: number
  // Trous dans le sol (bassins des poolrooms, voir PoolBasin), en
  // coordonnées monde. Constante de module : le sol est reconstruit si la
  // référence change.
  floorHoles?: ZoneBounds[]
  // false : pas de sol dessiné (salle entièrement occupée par un bassin) ;
  // les trous restent déclarés pour les déplacements
  showFloor?: boolean
}

// Une zone = sol + plafond + murs, de n'importe quelle taille rectangulaire.
// Les murs sont découpés autour de leurs ouvertures et sont de vrais
// obstacles (colliders), ce qui permet des salles de largeurs différentes
// reliées par des passages.
export function RoomShell({
  id,
  bounds,
  openings = {},
  theme = BACKROOMS_THEME,
  height = ROOM_HEIGHT,
  floorHoles = NO_HOLES,
  showFloor = true,
}: RoomShellProps) {
  const wallCenterY = FLOOR_Y + height / 2
  const wallSkinFor = (side: WallSide) => theme.wallBySide?.[side] ?? theme.wall

  const width = bounds.maxX - bounds.minX
  const depth = bounds.maxZ - bounds.minZ
  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerZ = (bounds.minZ + bounds.maxZ) / 2

  // Les reflets des surfaces métal suivent l'éclairage autour du centre de
  // la salle (voir skinMaterial)
  const roomCenter = { x: centerX, z: centerZ }
  const floorMaterial = useSkinMaterial(theme.floor, width, depth, roomCenter)
  const floorGeometry = useMemo(
    () => (showFloor ? buildFloorGeometry(bounds, floorHoles) : null),
    [bounds, floorHoles, showFloor],
  )
  useEffect(() => () => floorGeometry?.dispose(), [floorGeometry])

  // Pour les déplacements (voir ground) : pas de sol dans les trous, et le
  // plafond de la salle à sa hauteur
  useEffect(() => {
    const ids = floorHoles.map((hole, i) => {
      const holeId = `${id}-hole-${i}`
      setFloorHole(holeId, hole)
      return holeId
    })
    setCeiling(id, bounds, FLOOR_Y + height)
    return () => {
      ids.forEach(removeFloorHole)
      removeCeiling(id)
    }
  }, [id, bounds, floorHoles, height])

  const { segments, jambs } = useMemo(() => {
    const sides = [
      solidSegments('minZ', bounds.minX, bounds.maxX, openings.minZ).map((s) => ({ s, start: bounds.minX, end: bounds.maxX })),
      solidSegments('maxZ', bounds.minX, bounds.maxX, openings.maxZ).map((s) => ({ s, start: bounds.minX, end: bounds.maxX })),
      solidSegments('minX', bounds.minZ, bounds.maxZ, openings.minX).map((s) => ({ s, start: bounds.minZ, end: bounds.maxZ })),
      solidSegments('maxX', bounds.minZ, bounds.maxZ, openings.maxX).map((s) => ({ s, start: bounds.minZ, end: bounds.maxZ })),
    ].flat()
    return {
      segments: sides.map(({ s }) => s),
      jambs: sides.flatMap(({ s, start, end }) => (s.thick ? segmentJambs(s, start, end, openings[s.side]) : [])),
    }
  }, [bounds, openings])

  const jambMaterial = useSkinMaterial(theme.wall, HALF_THICKNESS, height, roomCenter)

  useEffect(() => {
    const ids = segments.map((segment, i) => {
      const colliderId = `${id}-wall-${i}`
      setCollider(colliderId, segmentCollider(segment, bounds))
      return colliderId
    })
    return () => ids.forEach(removeCollider)
  }, [id, segments, bounds])

  // Passages en arche de cette salle
  const arches = (Object.keys(openings) as WallSide[]).flatMap((side) =>
    (openings[side] ?? []).flatMap((opening) => (opening.arch ? [{ side, opening, arch: opening.arch }] : [])),
  )

  return (
    <>
      {arches.map(({ side, opening, arch }) => (
        <ArchFill
          key={`arch-${side}-${opening.from}`}
          id={id}
          side={side}
          opening={opening}
          arch={arch}
          bounds={bounds}
          skin={wallSkinFor(side)}
          roomCenter={roomCenter}
          roomHeight={height}
        />
      ))}
      {floorGeometry && (
        <mesh position={[centerX, FLOOR_Y, centerZ]} rotation={[-Math.PI / 2, 0, 0]} material={floorMaterial} geometry={floorGeometry} receiveShadow />
      )}
      <mesh position={[centerX, FLOOR_Y + height, centerZ]} rotation={[Math.PI / 2, 0, 0]} material={ceilingGroutMaterial}>
        <planeGeometry args={[width, depth]} />
      </mesh>
      {segments.map((segment, i) => (
        <WallSegmentMesh
          key={i}
          segment={segment}
          bounds={bounds}
          skin={wallSkinFor(segment.side)}
          roomCenter={roomCenter}
          height={height}
        />
      ))}
      {jambs.map((jamb, i) => {
        const { position, rotationY } = jambTransform(jamb, bounds, wallCenterY)
        return (
          <mesh key={`jamb-${i}`} position={position} rotation={[0, rotationY, 0]} material={jambMaterial} receiveShadow>
            <planeGeometry args={[HALF_THICKNESS, height]} />
          </mesh>
        )
      })}
    </>
  )
}
