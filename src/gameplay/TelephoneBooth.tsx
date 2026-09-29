import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { ModelBoundary } from '../scene/ModelBoundary'
import { registerInteractable } from '../interaction/interactionState'
import { openPhoneMenu } from '../network/phoneState'
import {
  PHONE_X,
  PHONE_Z,
  PHONE_ROTATION_Y,
  PHONE_TARGET_SIZE,
  PHONE_INTERACT_DISTANCE,
} from './telephoneBoothConfig'

const MODEL_PATH = '/models/props/telephone_booth.glb'

const FLOOR_Y = -ROOM_HEIGHT / 2
const POSITION = new THREE.Vector3(PHONE_X, FLOOR_Y, PHONE_Z)

function TelephoneBoothModel() {
  const { scene } = useGLTF(MODEL_PATH)

  // Même normalisation que pour l'ours : on ne connaît ni l'échelle ni
  // l'origine du modèle téléchargé, on le remet à la taille voulue, centré,
  // avec la base à y = 0.
  const model = useMemo(() => {
    const clone = scene.clone(true)

    const box = new THREE.Box3().setFromObject(clone)
    const size = box.getSize(new THREE.Vector3())
    clone.scale.setScalar(PHONE_TARGET_SIZE / Math.max(size.x, size.y, size.z))

    const scaledBox = new THREE.Box3().setFromObject(clone)
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3())
    clone.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z)

    return clone
  }, [scene])

  useEffect(
    () =>
      registerInteractable({
        id: 'telephone-booth',
        x: PHONE_X,
        z: PHONE_Z,
        maxDistance: PHONE_INTERACT_DISTANCE,
        label: 'Utiliser le téléphone',
        onInteract: openPhoneMenu,
      }),
    [],
  )

  return (
    <group position={POSITION} rotation={[0, PHONE_ROTATION_Y, 0]}>
      <primitive object={model} />
    </group>
  )
}

export function TelephoneBooth() {
  return (
    <ModelBoundary name={MODEL_PATH}>
      <TelephoneBoothModel />
    </ModelBoundary>
  )
}
