import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { setLoadingPhase } from './loadingState'

// Avoir les fichiers en mémoire ne suffit pas à éviter les à-coups : la
// toute première fois qu'un objet est dessiné, la carte graphique doit
// encore (1) compiler le shader de son matériau — pour CHAQUE combinaison
// matériau + nombre de lumières — et (2) recevoir ses textures. C'est ce
// travail, fait au milieu de la partie, qui faisait freezer le jeu à
// l'ouverture d'une nouvelle salle.
//
// Ce composant est placé dans le même <Suspense> que la scène : React ne le
// monte qu'une fois TOUT le contenu prêt (modèles et textures décodés). Il
// force alors ce travail tant que l'écran de chargement est encore affiché.
export function SceneWarmup() {
  const get = useThree((state) => state.get)

  useEffect(() => {
    let cancelled = false
    const { gl, scene, camera } = get()

    async function warmUp() {
      // Compile d'avance les shaders de tous les objets de la scène, en
      // parallèle quand le navigateur le permet (sans bloquer l'affichage).
      await gl.compileAsync(scene, camera)
      if (cancelled) return

      // Envoie chaque texture à la carte graphique dès maintenant.
      const textures = new Set<THREE.Texture>()
      scene.traverse((object) => {
        const material = (object as THREE.Mesh).material
        if (!material) return
        const materials = Array.isArray(material) ? material : [material]
        materials.forEach((mat) => {
          Object.values(mat).forEach((value) => {
            if (value instanceof THREE.Texture) textures.add(value)
          })
        })
      })
      textures.forEach((texture) => gl.initTexture(texture))

      // Laisse passer deux images complètes, rendues derrière l'écran de
      // chargement, pour que le reste du travail de première image soit fait.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      if (cancelled) return

      setLoadingPhase('ready')
    }

    warmUp().catch((error) => {
      // Au pire, on perd le préchauffage — pas une raison de bloquer le jeu.
      console.warn('[chargement] préchauffage de la scène incomplet', error)
      if (!cancelled) setLoadingPhase('ready')
    })

    return () => {
      cancelled = true
    }
  }, [get])

  return null
}
