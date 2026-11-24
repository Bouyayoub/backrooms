import { useEffect, useMemo } from 'react'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { setOverheadCollider, removeOverheadCollider } from './colliders'
import { FLOOR_Y } from './dimensions'
import { tileTexture } from './textureUtils'
import { CROUCH_CLEARANCE, PIPE_COLORS, getMazePipes, type MazePipes } from '../gameplay/mazePipes'
import { useMaze } from '../gameplay/mazeState'

// LES TUYAUX DU LABYRINTHE DU -2 (placement : gameplay/mazePipes).
// Tous les morceaux (tronçons, colliers, coudes, vannes) sont fusionnés en
// UN SEUL maillage : un seul appel de dessin quel que soit leur nombre. La
// teinte de chaque tuyau est une couleur de sommet, posée sur la texture
// d'acier rouillé (celle des grilles du niveau 0). Les coordonnées de
// texture sont en mètres (comme les murs) : la rouille garde la même
// taille sur un tuyau de 30 m et sur un collier de 8 cm.
// Les passages accroupis reçoivent un obstacle en hauteur : on n'y passe
// que la tête sous CROUCH_CLEARANCE (voir PlayerController).

const RUST_TEXTURES = ['/textures/grate/rusty_metal_color.jpg', '/textures/grate/rusty_metal_normal.jpg', '/textures/grate/rusty_metal_roughness.jpg']
// Une répétition de texture tous les TEXTURE_SIZE mètres
const TEXTURE_SIZE = 0.6
const SIDES = 14

const UP = new THREE.Vector3(0, 1, 0)
const AXES = { x: new THREE.Vector3(1, 0, 0), y: UP, z: new THREE.Vector3(0, 0, 1) }
const matrix = new THREE.Matrix4()
const position = new THREE.Vector3()
const quaternion = new THREE.Quaternion()
const direction = new THREE.Vector3()
const ONE = new THREE.Vector3(1, 1, 1)

// Prépare un morceau : coordonnées de texture mises à l'échelle (u autour
// du tuyau, v le long), placé dans le monde, teinté
function place(geometry: THREE.BufferGeometry, uScale: number, vScale: number, color: THREE.Color) {
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale)
  geometry.applyMatrix4(matrix.compose(position, quaternion, ONE))
  const colors = new Float32Array(geometry.getAttribute('position').count * 3)
  for (let i = 0; i < colors.length; i += 3) colors.set([color.r, color.g, color.b], i)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

// Tour d'un tuyau de rayon r, en répétitions de texture (au moins une)
const around = (r: number) => Math.max(1, Math.round((2 * Math.PI * r) / TEXTURE_SIZE))

function buildGeometry(pipes: MazePipes) {
  const colors = PIPE_COLORS.map((c) => new THREE.Color(c))
  const parts: THREE.BufferGeometry[] = []

  for (const s of pipes.segments) {
    direction.set(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2])
    const length = direction.length()
    position.set((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2)
    quaternion.setFromUnitVectors(UP, direction.normalize())
    // Bouts ouverts : ils finissent toujours dans un mur, le sol ou le plafond
    const geometry = new THREE.CylinderGeometry(s.radius, s.radius, length, SIDES, 1, true)
    parts.push(place(geometry, around(s.radius), length / TEXTURE_SIZE, colors[s.color]))
  }
  for (const c of pipes.collars) {
    position.set(...c.at)
    quaternion.setFromUnitVectors(UP, AXES[c.axis])
    const geometry = new THREE.CylinderGeometry(c.radius, c.radius, c.length, SIDES, 1, false)
    parts.push(place(geometry, around(c.radius), c.length / TEXTURE_SIZE, colors[c.color]))
  }
  quaternion.identity()
  for (const j of pipes.joints) {
    position.set(...j.at)
    const geometry = new THREE.SphereGeometry(j.radius, SIDES, 8)
    parts.push(place(geometry, around(j.radius), (Math.PI * j.radius) / TEXTURE_SIZE, colors[j.color]))
  }
  for (const v of pipes.valves) {
    // Tige, du tuyau au volant
    direction.set(v.at[0] - v.stemFrom[0], v.at[1] - v.stemFrom[1], v.at[2] - v.stemFrom[2])
    const length = direction.length()
    position.set((v.at[0] + v.stemFrom[0]) / 2, (v.at[1] + v.stemFrom[1]) / 2, (v.at[2] + v.stemFrom[2]) / 2)
    quaternion.setFromUnitVectors(UP, direction.normalize())
    parts.push(place(new THREE.CylinderGeometry(0.025, 0.025, length, 8, 1, true), 1, length / TEXTURE_SIZE, colors[3]))
    // Volant : un anneau et quatre rayons, dans le plan perpendiculaire à la tige
    position.set(...v.at)
    quaternion.setFromUnitVectors(AXES.z, AXES[v.facing])
    parts.push(place(new THREE.TorusGeometry(0.15, 0.022, 6, 20), 3, 0.2, colors[v.color]))
    for (const angle of [0, Math.PI / 2]) {
      const spoke = new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6, 1, true)
      spoke.rotateZ(angle)
      parts.push(place(spoke, 1, 0.5, colors[v.color]))
    }
  }

  const merged = mergeGeometries(parts)
  parts.forEach((p) => p.dispose())
  merged.computeBoundingSphere()
  return merged
}

export function MazePipes() {
  const maze = useMaze()
  const pipes = getMazePipes(maze)
  const geometry = useMemo(() => buildGeometry(pipes), [pipes])
  useEffect(() => () => geometry.dispose(), [geometry])

  const [color, normal, roughness] = useTexture(RUST_TEXTURES)
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: tileTexture(color, 1, 1),
        normalMap: tileTexture(normal, 1, 1, THREE.NoColorSpace),
        roughnessMap: tileTexture(roughness, 1, 1, THREE.NoColorSpace),
        metalness: 0.45,
        vertexColors: true,
      }),
    [color, normal, roughness],
  )
  useEffect(() => () => material.dispose(), [material])

  // Obstacles en hauteur des passages accroupis
  useEffect(() => {
    const ids = pipes.crouch.map((passage, i) => {
      const id = `maze-crouch-${i}`
      setOverheadCollider(id, { ...passage.box, minY: FLOOR_Y + CROUCH_CLEARANCE })
      return id
    })
    return () => ids.forEach(removeOverheadCollider)
  }, [pipes])

  return <mesh geometry={geometry} material={material} receiveShadow />
}
