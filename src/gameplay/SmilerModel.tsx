import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

// LE SMILER (« Smiler (Backrooms) », Sketchfab, CC BY, voir CREDITS.md) :
// le corps de l'Entité 66 quand elle sort du conduit dans une salle mortelle
// (B2). Un corps noir et maigre, un visage blanc (yeux et sourire) qu'on
// fait briller dans le noir. Rig Mixamo avec une seule animation (le cri,
// « screamer », 2,8 s) : on n'en joue pas le temps réel, c'est l'attaque qui
// choisit l'instant affiché (`clipTime`), pour rester calée sur la mort.

export const SMILER_PATH = '/models/monster/smiler.glb'
// Taille : plus grand que le joueur
const SMILER_HEIGHT = 2.25
// Le visage : blanc, plus lumineux que tout le reste (non éclairé)
const FACE_COLOR = new THREE.Color('#fff4dc').multiplyScalar(1.6)
const FACE_MATERIAL_NAME = 'Material.004'

// Le cri a été exporté avec un bassin très loin de celui du modèle au repos
// (unités Mixamo / Sketchfab différentes) : joué tel quel, le corps part à
// plusieurs mètres au-dessus. On garde seulement le mouvement relatif du
// bassin, recalé sur sa position de repos.
function recenterHips(source: THREE.AnimationClip, model: THREE.Object3D) {
  const clip = source.clone()
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.position') || !track.name.includes('Hips')) continue
    const hips = model.getObjectByName(track.name.slice(0, -'.position'.length))
    if (!hips) continue
    const values = track.values
    const first = [values[0], values[1], values[2]]
    for (let i = 0; i < values.length; i += 3) {
      values[i] = hips.position.x + values[i] - first[0]
      values[i + 1] = hips.position.y + values[i + 1] - first[1]
      values[i + 2] = hips.position.z + values[i + 2] - first[2]
    }
  }
  return clip
}

// `headOut` : reçoit à chaque image la position (monde) de sa tête, pour y
// diriger le regard du joueur tué (le cri l'accroupit)
export function SmilerModel({ clipTime, headOut }: { clipTime: () => number; headOut?: THREE.Vector3 }) {
  const { scene, animations } = useGLTF(SMILER_PATH)
  const { root, mixer, action, materials, head, duration } = useMemo(() => {
    const model = cloneSkinned(scene)
    const materials: THREE.Material[] = []
    model.traverse((object) => {
      const mesh = object as THREE.SkinnedMesh
      if (!mesh.isMesh) return
      const source = mesh.material as THREE.MeshStandardMaterial
      const face = source.name === FACE_MATERIAL_NAME
      // Sans éclairage : le corps est un aplat noir, le visage brille
      const material = new THREE.MeshBasicMaterial({
        color: face ? FACE_COLOR : new THREE.Color('#000000'),
        toneMapped: !face,
        fog: !face,
        side: THREE.DoubleSide,
      })
      mesh.material = material
      mesh.frustumCulled = false
      materials.push(material)
    })
    const mixer = new THREE.AnimationMixer(model)
    const clip = animations[0] ? recenterHips(animations[0], model) : null
    const action = clip ? mixer.clipAction(clip) : null
    action?.play()
    // Taille et base au sol, mesurées sur la première image du cri
    mixer.setTime(0)
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model, true)
    const size = box.getSize(new THREE.Vector3())
    const scale = SMILER_HEIGHT / Math.max(size.y, 0.001)
    const root = new THREE.Group()
    model.scale.multiplyScalar(scale)
    const center = box.getCenter(new THREE.Vector3())
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
    root.add(model)
    const head = model.getObjectByName('mixamorigHead_06') ?? null
    return { root, mixer, action, materials, head, duration: clip ? clip.duration : 0 }
  }, [scene, animations])

  // L'animation est (re)lancée au montage : en développement, React monte,
  // démonte puis remonte le composant, et l'arrêt du démontage la figeait
  // (le Smiler restait en T)
  useEffect(() => {
    action?.play()
    return () => {
      mixer.stopAllAction()
    }
  }, [mixer, action])
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])

  useFrame(() => {
    mixer.setTime(THREE.MathUtils.clamp(clipTime(), 0, Math.max(0, duration - 0.001)))
    if (head && headOut) {
      root.updateMatrixWorld(true)
      head.getWorldPosition(headOut)
    }
  })

  return <primitive object={root} />
}

useGLTF.preload(SMILER_PATH)
