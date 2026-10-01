import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_HEIGHT } from './dimensions'
import { setCollider, removeCollider } from './colliders'
import {
  PILLAR_WIDTH_X,
  PILLAR_WIDTH_Z,
  PILLAR_ROW_START_Z,
  PILLAR_ROW_END_Z,
  PILLAR_ROW_SPACING,
  PILLAR_X_OFFSET,
  PILLAR_ZIGZAG_SHIFT,
} from './pillarHallConfig'

const WALL_TILE_SIZE = 2 // même échelle de motif que les autres murs

// Dessus/dessous : jamais vus (noyés dans le plafond et le sol), couleur
// unie plutôt que de leur calculer une répétition de texture pour rien.
const capMaterial = new THREE.MeshStandardMaterial({ color: '#4a3f2a', roughness: 0.95 })

type PillarPosition = { x: number; z: number }

function buildLayout(): PillarPosition[] {
  const positions: PillarPosition[] = []
  let row = 0
  for (let z = PILLAR_ROW_START_Z; z >= PILLAR_ROW_END_Z; z -= PILLAR_ROW_SPACING) {
    // Décalage alterné d'une rangée sur deux : casse l'alignement parfait,
    // pour mieux boucher la vue en diagonale plutôt qu'en ligne droite.
    const shift = row % 2 === 0 ? 0 : PILLAR_ZIGZAG_SHIFT
    positions.push({ x: -PILLAR_X_OFFSET - shift, z })
    positions.push({ x: PILLAR_X_OFFSET + shift, z })
    row++
  }
  return positions
}

function makeWallMaterial(source: THREE.Texture, width: number, height: number) {
  // .clone() : useTexture met la texture d'origine en cache pour toute
  // l'app — il en faut une copie indépendante par taille de répétition.
  const texture = source.clone()
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(width / WALL_TILE_SIZE, height / WALL_TILE_SIZE)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 })
}

// Piliers rectangulaires de la salle profonde : un seul InstancedMesh pour
// tous (même principe que les dalles du plafond), avec une collision statique
// par pilier enregistrée une fois au montage. Chaque pilier est libre-
// debout : contrairement aux rebords d'un mur, ses 4 faces verticales sont
// toutes vues en en faisant le tour, donc toutes texturées (pas de couleur
// unie en guise de raccourci ici).
export function PillarField() {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const layout = useMemo(buildLayout, [])
  const wallColorMap = useTexture('/textures/wall/wall_color.jpg')

  // Rectangulaire : les faces ±X (larges) et ±Z (étroites) n'ont pas la
  // même taille réelle, donc pas la même répétition — sinon le motif
  // apparaîtrait écrasé sur l'une des deux paires.
  const sideXMaterial = useMemo(
    () => makeWallMaterial(wallColorMap, PILLAR_WIDTH_Z, ROOM_HEIGHT),
    [wallColorMap],
  )
  const sideZMaterial = useMemo(
    () => makeWallMaterial(wallColorMap, PILLAR_WIDTH_X, ROOM_HEIGHT),
    [wallColorMap],
  )

  // Ordre attendu par BoxGeometry pour un tableau de matériaux : +x, -x, +y, -y, +z, -z
  const materials = useMemo(
    () => [sideXMaterial, sideXMaterial, capMaterial, capMaterial, sideZMaterial, sideZMaterial],
    [sideXMaterial, sideZMaterial],
  )

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const dummy = new THREE.Object3D()
    layout.forEach((pillar, i) => {
      dummy.position.set(pillar.x, 0, pillar.z)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }, [layout])

  useEffect(() => {
    const ids = layout.map((pillar, i) => {
      const id = `pillar-${i}`
      setCollider(id, {
        minX: pillar.x - PILLAR_WIDTH_X / 2,
        maxX: pillar.x + PILLAR_WIDTH_X / 2,
        minZ: pillar.z - PILLAR_WIDTH_Z / 2,
        maxZ: pillar.z + PILLAR_WIDTH_Z / 2,
      })
      return id
    })
    return () => ids.forEach(removeCollider)
  }, [layout])

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, layout.length]}
      material={materials}
      receiveShadow
    >
      <boxGeometry args={[PILLAR_WIDTH_X, ROOM_HEIGHT, PILLAR_WIDTH_Z]} />
    </instancedMesh>
  )
}
