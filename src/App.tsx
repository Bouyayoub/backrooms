import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { Scene } from './scene/Scene'
import { PlayerController } from './player/PlayerController'
import { CameraFlash } from './photo/CameraFlash'
import { PhotoCapture } from './photo/PhotoCapture'
import { Viewfinder } from './photo/Viewfinder'
import { Gallery } from './photo/Gallery'
import { InteractionSystem } from './interaction/InteractionSystem'
import { InteractionPrompt } from './interaction/InteractionPrompt'
import { BoardView } from './board/BoardView'
import { DepositResult } from './board/DepositResult'
import './board/objectivesDebug'
import { PhoneMenu } from './network/PhoneMenu'
import { useNetworkSync } from './network/useNetworkSync'
import { VirtualJoystick } from './input/VirtualJoystick'
import { ActionButtons } from './input/ActionButtons'
import { LookControls } from './input/LookControls'
import { useKeyboardMovement } from './input/useKeyboardMovement'
import { useKeyboardActions } from './input/useKeyboardActions'
import { useKeyboardPhoto } from './input/useKeyboardPhoto'
import { useKeyboardInteract } from './input/useKeyboardInteract'
import { useAmbientSound } from './audio/useAmbientSound'
import { PerfMonitor } from './debug/PerfMonitor'
import './debug/debugFlags'
import './App.css'

function App() {
  useKeyboardMovement()
  useKeyboardActions()
  useKeyboardPhoto()
  useKeyboardInteract()
  useAmbientSound()
  useNetworkSync()

  return (
    <>
      <Canvas className="scene-canvas" shadows>
        <Suspense fallback={null}>
          <Scene />
          <PlayerController />
        </Suspense>
        {import.meta.env.DEV && <PerfMonitor />}
        <CameraFlash />
        <PhotoCapture />
        <InteractionSystem />
        <LookControls />
      </Canvas>
      <VirtualJoystick />
      <ActionButtons />
      <Viewfinder />
      <Gallery />
      <BoardView />
      <DepositResult />
      <PhoneMenu />
      <InteractionPrompt />
    </>
  )
}

export default App
