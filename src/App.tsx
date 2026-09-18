import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Scene } from './scene/Scene'
import './App.css'

function App() {
  return (
    <Canvas
      className="scene-canvas"
      shadows
      camera={{ position: [0, 0.2, 6], fov: 70 }}
    >
      <Scene />
      <OrbitControls target={[0, 0, 0]} />
    </Canvas>
  )
}

export default App
