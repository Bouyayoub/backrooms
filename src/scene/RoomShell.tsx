import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT } from './dimensions'
import { tileTexture } from './textureUtils'
import { setCollider, removeCollider } from './colliders'
import type { ZoneBounds } from './zoneConfig'

const WALL_TILE_SIZE = 2 // taille (en unités) d'une répétition du papier peint
const FLOOR_TILE_SIZE = 1.5 // idem pour la moquette
// Épaisseur des colliders des murs, posés côté extérieur de la paroi : le
// joueur s'arrête à son rayon de collision de la surface visible.
const WALL_COLLIDER_THICKNESS = 0.3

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

type WallSegment = { side: WallSide; from: number; to: number }

// Les morceaux pleins d'un mur : tout le mur, moins ses ouvertures.
function solidSegments(side: WallSide, start: number, end: number, openings: WallOpening[] = []) {
  const segments: WallSegment[] = []
  let cursor = start
  ;[...openings]
    .sort((a, b) => a.from - b.from)
    .forEach((opening) => {
      if (opening.from > cursor) segments.push({ side, from: cursor, to: opening.from })
      cursor = Math.max(cursor, opening.to)
    })
  if (cursor < end) segments.push({ side, from: cursor, to: end })
  return segments
}

// Position et orientation d'un morceau de mur. Un plan est visible du côté
// de sa normale (+Z par défaut) : on le tourne pour qu'il regarde
// l'intérieur de la salle.
function segmentTransform(segment: WallSegment, bounds: ZoneBounds) {
  const middle = (segment.from + segment.to) / 2
  switch (segment.side) {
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

function segmentCollider(segment: WallSegment, bounds: ZoneBounds) {
  const t = WALL_COLLIDER_THICKNESS
  switch (segment.side) {
    case 'minZ':
      return { minX: segment.from, maxX: segment.to, minZ: bounds.minZ - t, maxZ: bounds.minZ }
    case 'maxZ':
      return { minX: segment.from, maxX: segment.to, minZ: bounds.maxZ, maxZ: bounds.maxZ + t }
    case 'minX':
      return { minX: bounds.minX - t, maxX: bounds.minX, minZ: segment.from, maxZ: segment.to }
    case 'maxX':
      return { minX: bounds.maxX, maxX: bounds.maxX + t, minZ: segment.from, maxZ: segment.to }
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

  const segments = useMemo(
    () => [
      ...solidSegments('minZ', bounds.minX, bounds.maxX, openings.minZ),
      ...solidSegments('maxZ', bounds.minX, bounds.maxX, openings.maxZ),
      ...solidSegments('minX', bounds.minZ, bounds.maxZ, openings.minX),
      ...solidSegments('maxX', bounds.minZ, bounds.maxZ, openings.maxX),
    ],
    [bounds, openings],
  )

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
    </>
  )
}
