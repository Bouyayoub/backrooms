import { Canvas } from '@react-three/fiber'
import { Scene } from './scene/Scene'
import { PlayerController } from './player/PlayerController'
import { VirtualJoystick } from './input/VirtualJoystick'
import { ActionButtons } from './input/ActionButtons'
import { LookControls } from './input/LookControls'
import { useKeyboardMovement } from './input/useKeyboardMovement'
import { useKeyboardActions } from './input/useKeyboardActions'
import './App.css'

function App() {
  useKeyboardMovement()
  useKeyboardActions()

  return (
    <>
      <Canvas className="scene-canvas" shadows>
        <Scene />
        <PlayerController />
        <LookControls />
      </Canvas>
      <VirtualJoystick />
      <ActionButtons />
    </>
  )
}

export default App
