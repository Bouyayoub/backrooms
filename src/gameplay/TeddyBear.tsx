import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { ROOM_HEIGHT, ROOM_WIDTH } from '../scene/dimensions'
import { ModelBoundary } from '../scene/ModelBoundary'
import { registerDetectable } from '../photo/objectDetection'
import { getZoneBounds } from '../scene/zoneConfig'

const MODEL_PATH = '/models/props/teddy_bear.glb'

const FLOOR_Y = -ROOM_HEIGHT / 2
const SECOND_ROOM_BOUNDS = getZoneBounds('second-room')
// Coin fond-droite de la deuxième salle : côté du muret droit, derrière lui
// vu depuis l'entrée (le mur secret), donc caché le temps qu'on le contourne.
const POSITION = new THREE.Vector3(ROOM_WIDTH / 2 - 1, FLOOR_Y, SECOND_ROOM_BOUNDS.minZ + 1.2)
const ROTATION_Y = 0.8
const TARGET_SIZE = 0.45 // plus grande dimension du modèle, en unités
const MAX_PHOTO_DISTANCE = 8

function TeddyBearModel() {
  const { scene } = useGLTF(MODEL_PATH)

  // On ne connaît ni l'échelle ni l'origine du modèle téléchargé : on le
  // remet à la taille voulue, centré, avec la base à y = 0. Le groupe qui le
  // contient peut alors être placé directement au sol.
  const { model, center, radius } = useMemo(() => {
    const clone = scene.clone(true)

    const box = new THREE.Box3().setFromObject(clone)
    const size = box.getSize(new THREE.Vector3())
    clone.scale.setScalar(TARGET_SIZE / Math.max(size.x, size.y, size.z))

    const scaledBox = new THREE.Box3().setFromObject(clone)
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3())
    const scaledSize = scaledBox.getSize(new THREE.Vector3())
    clone.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z)

    return {
      model: clone,
      // Le modèle est centré sur l'axe vertical du groupe : son centre est
      // donc juste au-dessus de la position, à mi-hauteur.
      center: POSITION.clone().add(new THREE.Vector3(0, scaledSize.y / 2, 0)),
      radius: scaledSize.length() / 2,
    }
  }, [scene])

  useEffect(
    () =>
      registerDetectable({
        instanceId: 'teddy-bear-1',
        objectiveId: 'teddy-bear',
        center,
        radius,
        maxDistance: MAX_PHOTO_DISTANCE,
      }),
    [center, radius],
  )

  return (
    <group position={POSITION} rotation={[0, ROTATION_Y, 0]}>
      <primitive object={model} />
    </group>
  )
}

export function TeddyBear() {
  return (
    <ModelBoundary name={MODEL_PATH}>
      <TeddyBearModel />
    </ModelBoundary>
  )
}
