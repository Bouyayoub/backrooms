import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { ModelBoundary } from '../scene/ModelBoundary'
import { fitModel } from '../scene/fitModel'

// Plaque de pression en pierre façon "Minecraft" ("pressure plate",
// Blocky_productions, voir CREDITS.md) : un objet d'un autre univers, qui
// renforce l'étrangeté des backrooms. Utilisée pour toutes les plaques de
// pression (sas de l'énigme 1, salles miroir de l'énigme 7).
const MODEL_PATH = '/models/props/pressure_plate.glb'

const FLOOR_Y = -ROOM_HEIGHT / 2
// Côté de la plaque, comme l'ancienne plaque grise
const PLATE_SIZE = 0.8
// Plaque enfoncée : écrasée au quart de son épaisseur, presque au ras du
// sol, retour visuel pour que l'autre joueur voie de loin si elle est tenue
const PRESSED_SCALE = 0.25
const PRESS_SPEED = 25

type PressurePlateModelProps = {
  x: number
  z: number
  // Lu à chaque frame : quelqu'un est-il sur la plaque ?
  isPressed: () => boolean
}

function PlateContent({ isPressed }: Pick<PressurePlateModelProps, 'isPressed'>) {
  const { scene } = useGLTF(MODEL_PATH)
  const model = useMemo(() => {
    // Plaque carrée : le côté fixe l'échelle, l'épaisseur suit
    const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3())
    const model = fitModel(scene, { height: (size.y * PLATE_SIZE) / size.x })
    // Le modèle contient le contour violet de sélection de Minecraft, fait
    // de lignes : une ligne ignore l'éclairage, il brillait même dans le noir
    model.traverse((object) => {
      if ((object as THREE.Line).isLine) object.visible = false
    })
    return model
  }, [scene])

  // Enfoncée par une mise à l'échelle verticale du groupe (base au sol)
  const groupRef = useRef<THREE.Group>(null)
  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    const target = isPressed() ? PRESSED_SCALE : 1
    group.scale.y = THREE.MathUtils.damp(group.scale.y, target, PRESS_SPEED, delta)
  })

  return (
    <group ref={groupRef}>
      <primitive object={model} />
    </group>
  )
}

export function PressurePlateModel({ x, z, isPressed }: PressurePlateModelProps) {
  return (
    <group position={[x, FLOOR_Y, z]}>
      <ModelBoundary name={MODEL_PATH}>
        <PlateContent isPressed={isPressed} />
      </ModelBoundary>
    </group>
  )
}
