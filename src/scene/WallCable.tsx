import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { ModelBoundary } from './ModelBoundary'

// CÂBLES ÉLECTRIQUES posés au mur ou au sol, avec les pièces du pack
// « Modular Electric Cables » (Poly Haven, CC0) : des tronçons droits avec
// leurs attaches, et un boîtier de jonction à chaque coude.
//
// Un câble = une ou plusieurs lignes brisées (`runs`), chacune plaquée sur
// une surface plane dont `normal` est la direction qui en sort (vers la
// salle pour un mur, vers le haut pour le sol). Les tronçons sont étirés
// pour remplir exactement chaque segment ; un boîtier couvre chaque point.
// Tout est dessiné en deux InstancedMesh (tronçons, boîtiers) par câble.
//
// `glow` : intensité de la lueur (lue chaque image), pour un câble qui
// s'allume quand le courant passe (salle A3) ; couleur `glowColor`.

export const CABLE_PATH = '/models/props/electric_cables.glb'
const STRAIGHT_NODE = 'cable_straight_long'
const BOX_NODE = 'cable_box_4way'
// Dimensions des pièces dans le modèle (m) : le câble court le long de +Y,
// son dos est contre le plan x = 0
const STRAIGHT_LENGTH = 0.607
const BOX_SIZE = 0.2

export type CablePoint = { x: number; y: number; z: number }
export type CableRun = { points: CablePoint[]; normal: CablePoint }

type Props = {
  runs: CableRun[]
  // Grossissement des pièces (1 = taille réelle : câble de 2,6 cm)
  scale?: number
  glow?: () => number
  glowColor?: string
}

const tmpMatrix = new THREE.Matrix4()
const basisX = new THREE.Vector3()
const basisY = new THREE.Vector3()
const basisZ = new THREE.Vector3()
const position = new THREE.Vector3()
const scaleVector = new THREE.Vector3()
const quaternion = new THREE.Quaternion()
const rotation = new THREE.Matrix4()

// Matrice d'une pièce : son X suit la normale de la surface, son Y la
// direction du câble ; origine en `at`
function pieceMatrix(at: THREE.Vector3, normal: THREE.Vector3, along: THREE.Vector3, sx: number, sy: number, sz: number) {
  basisX.copy(normal).normalize()
  basisY.copy(along).normalize()
  basisZ.crossVectors(basisX, basisY).normalize()
  rotation.makeBasis(basisX, basisY, basisZ)
  quaternion.setFromRotationMatrix(rotation)
  scaleVector.set(sx, sy, sz)
  return tmpMatrix.compose(at, quaternion, scaleVector)
}

function buildMatrices(runs: CableRun[], scale: number) {
  const straights: THREE.Matrix4[] = []
  const boxes: THREE.Matrix4[] = []
  const half = (BOX_SIZE * scale) / 2
  for (const run of runs) {
    const normal = new THREE.Vector3(run.normal.x, run.normal.y, run.normal.z)
    const points = run.points.map((p) => new THREE.Vector3(p.x, p.y, p.z))
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      const along = b.clone().sub(a)
      const length = along.length()
      along.normalize()
      // Entre les boîtiers des deux bouts
      const usable = length - 2 * half
      if (usable > 0.01) {
        const count = Math.max(1, Math.round(usable / (STRAIGHT_LENGTH * scale)))
        const pieceLength = usable / count
        for (let k = 0; k < count; k++) {
          position.copy(a).addScaledVector(along, half + k * pieceLength)
          straights.push(pieceMatrix(position, normal, along, scale, pieceLength / STRAIGHT_LENGTH, scale).clone())
        }
      }
    }
    // Un boîtier sur chaque point, orienté selon le segment qui en part (ou
    // qui y arrive, pour le dernier)
    points.forEach((p, i) => {
      const next = points[i + 1] ?? p
      const previous = points[i - 1] ?? p
      const along = i < points.length - 1 ? next.clone().sub(p) : p.clone().sub(previous)
      if (along.lengthSq() < 1e-6) along.set(0, 1, 0)
      along.normalize()
      position.copy(p).addScaledVector(along, -half)
      boxes.push(pieceMatrix(position, normal, along, scale, scale, scale).clone())
    })
  }
  return { straights, boxes }
}

function CableMeshes({ runs, scale = 1.6, glow, glowColor = '#39ff5a' }: Props) {
  const { scene } = useGLTF(CABLE_PATH)
  const pieces = useMemo(() => {
    const find = (name: string) => {
      let mesh: THREE.Mesh | null = null
      scene.getObjectByName(name)?.traverse((object) => {
        if (!mesh && (object as THREE.Mesh).isMesh) mesh = object as THREE.Mesh
      })
      return mesh as THREE.Mesh | null
    }
    return { straight: find(STRAIGHT_NODE), box: find(BOX_NODE) }
  }, [scene])

  // Un câble qui s'allume a ses propres matériaux
  const materials = useMemo(() => {
    const own = (mesh: THREE.Mesh | null) => {
      if (!mesh) return null
      const source = mesh.material as THREE.MeshStandardMaterial
      if (!glow) return source
      const material = source.clone()
      material.emissive = new THREE.Color(glowColor)
      material.emissiveIntensity = 0
      return material
    }
    return { straight: own(pieces.straight), box: own(pieces.box) }
  }, [pieces, glow, glowColor])
  useEffect(
    () => () => {
      if (!glow) return
      materials.straight?.dispose()
      materials.box?.dispose()
    },
    [materials, glow],
  )

  const { straights, boxes } = useMemo(() => buildMatrices(runs, scale), [runs, scale])
  const straightRef = useRef<THREE.InstancedMesh>(null)
  const boxRef = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const apply = (mesh: THREE.InstancedMesh | null, matrices: THREE.Matrix4[]) => {
      if (!mesh) return
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
      mesh.instanceMatrix.needsUpdate = true
    }
    apply(straightRef.current, straights)
    apply(boxRef.current, boxes)
  }, [straights, boxes])

  useFrame(() => {
    if (!glow) return
    const intensity = glow()
    if (materials.straight) materials.straight.emissiveIntensity = intensity
    if (materials.box) materials.box.emissiveIntensity = intensity
  })

  if (!pieces.straight || !pieces.box || !materials.straight || !materials.box) return null
  return (
    <>
      <instancedMesh
        ref={straightRef}
        args={[pieces.straight.geometry, materials.straight, straights.length]}
        frustumCulled={false}
      />
      <instancedMesh ref={boxRef} args={[pieces.box.geometry, materials.box, boxes.length]} frustumCulled={false} />
    </>
  )
}

export function WallCable(props: Props) {
  return (
    <ModelBoundary name={CABLE_PATH}>
      <CableMeshes {...props} />
    </ModelBoundary>
  )
}

useGLTF.preload(CABLE_PATH)
