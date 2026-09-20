import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { Scene } from './scene/Scene'
import { PlayerController } from './player/PlayerController'
import { VirtualJoystick } from './input/VirtualJoystick'
import { ActionButtons } from './input/ActionButtons'
import { LookControls } from './input/LookControls'
import { useKeyboardMovement } from './input/useKeyboardMovement'
import { useKeyboardActions } from './input/useKeyboardActions'
import { useAmbientSound } from './audio/useAmbientSound'
import './App.css'

function App() {
  useKeyboardMovement()
  useKeyboardActions()
  useAmbientSound()

  return (
    <>
      <Canvas className="scene-canvas" shadows>
        <Suspense fallback={null}>
          <Scene />
          <PlayerController />
        </Suspense>
        <LookControls />
      </Canvas>
      <VirtualJoystick />
      <ActionButtons />
    </>
  )
}

export default App
