import { useFrame, useThree } from '@react-three/fiber'

// OUTIL DE DÉVELOPPEMENT : publie dans window.__renderInfo le nombre d'appels
// de dessin et de triangles de la dernière image (mesures de performance,
// voir tools/capture-game.mjs). Monté seulement en développement.
export function RenderInfoProbe() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const get = useThree((state) => state.get)
  useFrame(() => {
    const { calls, triangles } = gl.info.render
    Object.assign(window, { __renderInfo: { calls, triangles }, __scene: scene, __camera: get().camera, __gl: gl })
  })
  return null
}
