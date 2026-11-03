import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { ModelBoundary } from './ModelBoundary'
import { fitModel, type FitSize } from './fitModel'

type FittedModelProps = FitSize & { path: string }

function FittedModelContent({ path, height, width, depth }: FittedModelProps) {
  const { scene } = useGLTF(path)
  // Objets fixes : matériaux partagés entre les copies, rien à modifier
  const model = useMemo(() => fitModel(scene, { height, width, depth }), [scene, height, width, depth])
  return <primitive object={model} />
}

// Modèle décoratif (pupitre, porte, boîtier...) posé à la taille voulue,
// base au sol de son groupe parent (qui fixe position et orientation).
export function FittedModel(props: FittedModelProps) {
  return (
    <ModelBoundary name={props.path}>
      <FittedModelContent {...props} />
    </ModelBoundary>
  )
}
