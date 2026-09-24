import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { Scene } from './scene/Scene'
import { PlayerController } from './player/PlayerController'
import { CameraFlash } from './photo/CameraFlash'
import { PhotoCapture } from './photo/PhotoCapture'
import { Viewfinder } from './photo/Viewfinder'
import { Gallery } from './photo/Gallery'
import { VirtualJoystick } from './input/VirtualJoystick'
import { ActionButtons } from './input/ActionButtons'
import { LookControls } from './input/LookControls'
import { useKeyboardMovement } from './input/useKeyboardMovement'
import { useKeyboardActions } from './input/useKeyboardActions'
import { useKeyboardPhoto } from './input/useKeyboardPhoto'
import { useAmbientSound } from './audio/useAmbientSound'
import './App.css'

function App() {
  useKeyboardMovement()
  useKeyboardActions()
  useKeyboardPhoto()
  useAmbientSound()

  return (
    <>
      <Canvas className="scene-canvas" shadows>
        <Suspense fallback={null}>
          <Scene />
          <PlayerController />
        </Suspense>
        <CameraFlash />
        <PhotoCapture />
        <LookControls />
      </Canvas>
      <VirtualJoystick />
      <ActionButtons />
      <Viewfinder />
      <Gallery />
    </>
  )
}

export default App
