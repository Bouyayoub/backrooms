import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT, WALL_THICKNESS } from './dimensions'
import { tileTexture } from './textureUtils'
import { setCollider, removeCollider } from './colliders'
import type { ZoneBounds } from './zoneConfig'

const WALL_TILE_SIZE = 2 // taille (en unités) d'une répétition du papier peint
const FLOOR_TILE_SIZE = 1.5 // idem pour la moquette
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
export type WallOpening = { from: number; to: number }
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
function segmentJambs(segment: WallSegment, start: number, end: number): Jamb[] {
  const jambs: Jamb[] = []
  if (segment.from > start) jambs.push({ side: segment.side, at: segment.from, towardPositive: false })
  if (segment.to < end) jambs.push({ side: segment.side, at: segment.to, towardPositive: true })
  return jambs
}

// Décalage de la face vers l'intérieur de la salle (murs épais seulement).
function inset(segment: WallSegment) {
  return segment.thick ? HALF_THICKNESS : 0
}

// Position et orientation d'un morceau de mur. Un plan est visible du côté
// de sa normale (+Z par défaut) : on le tourne pour qu'il regarde
// l'intérieur de la salle.
function segmentTransform(segment: WallSegment, bounds: ZoneBounds) {
  const middle = (segment.from + segment.to) / 2
  const d = inset(segment)
  switch (segment.side) {
    case 'minZ':
      return { position: [middle, 0, bounds.minZ + d] as const, rotationY: 0 }
    case 'maxZ':
      return { position: [middle, 0, bounds.maxZ - d] as const, rotationY: Math.PI }
    case 'minX':
      return { position: [bounds.minX + d, 0, middle] as const, rotationY: Math.PI / 2 }
    case 'maxX':
      return { position: [bounds.maxX - d, 0, middle] as const, rotationY: -Math.PI / 2 }
  }
}

// Le tableau couvre la demi-épaisseur entre la face du mur et la frontière.
// Rotations : un plan regarde +Z par défaut ; π/2 → +X, -π/2 → -X, π → -Z.
function jambTransform(jamb: Jamb, bounds: ZoneBounds) {
  const q = HALF_THICKNESS / 2
  switch (jamb.side) {
    case 'minZ':
      return { position: [jamb.at, 0, bounds.minZ + q] as const, rotationY: jamb.towardPositive ? Math.PI / 2 : -Math.PI / 2 }
    case 'maxZ':
      return { position: [jamb.at, 0, bounds.maxZ - q] as const, rotationY: jamb.towardPositive ? Math.PI / 2 : -Math.PI / 2 }
    case 'minX':
      return { position: [bounds.minX + q, 0, jamb.at] as const, rotationY: jamb.towardPositive ? 0 : Math.PI }
    case 'maxX':
      return { position: [bounds.maxX - q, 0, jamb.at] as const, rotationY: jamb.towardPositive ? 0 : Math.PI }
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

function WallSegmentMesh({
  segment,
  bounds,
  wallColorMap,
}: {
  segment: WallSegment
  bounds: ZoneBounds
  wallColorMap: THREE.Texture
}) {
  const length = segment.to - segment.from
  // Chaque morceau a sa propre répétition de texture, calée sur sa longueur,
  // pour que le papier peint garde la même échelle partout.
  const material = useMemo(() => {
    const texture = tileTexture(wallColorMap, length / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshLambertMaterial({ map: texture })
  }, [wallColorMap, length])
  const { position, rotationY } = segmentTransform(segment, bounds)

  return (
    <mesh position={position} rotation={[0, rotationY, 0]} material={material} receiveShadow>
      <planeGeometry args={[length, ROOM_HEIGHT]} />
    </mesh>
  )
}

type RoomShellProps = {
  // Identifiant unique, préfixe des colliders de ses murs.
  id: string
  bounds: ZoneBounds
  openings?: WallOpenings
}

// Une zone = sol + plafond + murs, de n'importe quelle taille rectangulaire.
// Les murs sont découpés autour de leurs ouvertures et sont de vrais
// obstacles (colliders), ce qui permet des salles de largeurs différentes
// reliées par des passages.
export function RoomShell({ id, bounds, openings = {} }: RoomShellProps) {
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')
  const floorColorMap = useTexture('/textures/floor/carpet_color.jpg')

  const width = bounds.maxX - bounds.minX
  const depth = bounds.maxZ - bounds.minZ
  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerZ = (bounds.minZ + bounds.maxZ) / 2

  const floorMaterial = useMemo(() => {
    const texture = tileTexture(floorColorMap, width / FLOOR_TILE_SIZE, depth / FLOOR_TILE_SIZE)
    return new THREE.MeshLambertMaterial({ map: texture })
  }, [floorColorMap, width, depth])

  const { segments, jambs } = useMemo(() => {
    const sides = [
      solidSegments('minZ', bounds.minX, bounds.maxX, openings.minZ).map((s) => ({ s, start: bounds.minX, end: bounds.maxX })),
      solidSegments('maxZ', bounds.minX, bounds.maxX, openings.maxZ).map((s) => ({ s, start: bounds.minX, end: bounds.maxX })),
      solidSegments('minX', bounds.minZ, bounds.maxZ, openings.minX).map((s) => ({ s, start: bounds.minZ, end: bounds.maxZ })),
      solidSegments('maxX', bounds.minZ, bounds.maxZ, openings.maxX).map((s) => ({ s, start: bounds.minZ, end: bounds.maxZ })),
    ].flat()
    return {
      segments: sides.map(({ s }) => s),
      jambs: sides.flatMap(({ s, start, end }) => (s.thick ? segmentJambs(s, start, end) : [])),
    }
  }, [bounds, openings])

  const jambMaterial = useMemo(() => {
    const texture = tileTexture(wallColorMap, HALF_THICKNESS / WALL_TILE_SIZE, ROOM_HEIGHT / WALL_TILE_SIZE)
    return new THREE.MeshLambertMaterial({ map: texture })
  }, [wallColorMap])

  useEffect(() => {
    const ids = segments.map((segment, i) => {
      const colliderId = `${id}-wall-${i}`
      setCollider(colliderId, segmentCollider(segment, bounds))
      return colliderId
    })
    return () => ids.forEach(removeCollider)
  }, [id, segments, bounds])

  return (
    <>
      <mesh position={[centerX, -ROOM_HEIGHT / 2, centerZ]} rotation={[-Math.PI / 2, 0, 0]} material={floorMaterial} receiveShadow>
        <planeGeometry args={[width, depth]} />
      </mesh>
      <mesh position={[centerX, ROOM_HEIGHT / 2, centerZ]} rotation={[Math.PI / 2, 0, 0]} material={ceilingGroutMaterial}>
        <planeGeometry args={[width, depth]} />
      </mesh>
      {segments.map((segment, i) => (
        <WallSegmentMesh key={i} segment={segment} bounds={bounds} wallColorMap={wallColorMap} />
      ))}
      {jambs.map((jamb, i) => {
        const { position, rotationY } = jambTransform(jamb, bounds)
        return (
          <mesh key={`jamb-${i}`} position={position} rotation={[0, rotationY, 0]} material={jambMaterial} receiveShadow>
            <planeGeometry args={[HALF_THICKNESS, ROOM_HEIGHT]} />
          </mesh>
        )
      })}
    </>
  )
}
