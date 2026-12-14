import { perfFlag } from './debug/perfFlags'
import { Suspense, lazy, useEffect } from 'react'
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
import { KeypadView } from './elevator/KeypadView'
import { useNetworkSync } from './network/useNetworkSync'
import { VirtualJoystick } from './input/VirtualJoystick'
import { ActionButtons } from './input/ActionButtons'
import { PauseButton } from './input/PauseButton'
import { HAS_MOUSE } from './input/pointerLock'
import { useSettings } from './settings/settings'
import { RotateHint } from './ui/RotateHint'
import { LookControls } from './input/LookControls'
import { useGameControls } from './input/useGameControls'
import { LockHint } from './input/LockHint'
import { PauseMenu } from './menu/PauseMenu'
import { EndScreen } from './ending/EndScreen'
import { useAutosave } from './save/autosave'
import { useAmbientSound } from './audio/useAmbientSound'
import { PerfMonitor } from './debug/PerfMonitor'
import { DeathOverlay } from './death/DeathOverlay'
import { CrackOverlay, DrownOverlay } from './death/DrownOverlay'
import { FloorFade } from './scene/FloorFade'
import { FlashlightHud } from './flashlight/FlashlightHud'
import { MazeMap } from './debug/MazeMap'
import { useDebugKeys } from './debug/debugKeys'
import { zoneAtPoint } from './scene/zoneConfig'
import { playerPosition } from './player/playerState'
import { LoadingScreen } from './loading/LoadingScreen'
import { SceneWarmup } from './loading/SceneWarmup'
import { RenderInfoProbe } from './debug/RenderInfoProbe'
import { loadAllAssets } from './loading/assetLoader'
import { setLoadingPhase, useLoadingState } from './loading/loadingState'
import './debug/debugFlags'
import { TRAILER_MODE } from './trailer/trailerMode'
import './App.css'

// Mode tournage du trailer (dev uniquement, voir trailer/trailerMode.ts) :
// chargé à la demande, absent d'une partie normale
const TrailerRig = lazy(() => import('./trailer/TrailerRig'))
const TrailerOverlay = lazy(() =>
  import('./trailer/TrailerOverlay').then((module) => ({ default: module.TrailerOverlay })),
)

// Zone du joueur local, pour les touches de debug (voir debugKeys)
function playerZone() {
  return zoneAtPoint(playerPosition.x, playerPosition.z)
}

function App() {
  useGameControls()
  useAutosave()
  useAmbientSound()
  useNetworkSync()
  useDebugKeys(playerZone)

  const { phase } = useLoadingState()
  // ATH tactile : toujours sur téléphone, au choix du joueur sur PC
  const { touchHud } = useSettings()
  const showTouchHud = !HAS_MOUSE || touchHud

  useEffect(() => {
    loadAllAssets().then(() => setLoadingPhase('preparing'))
  }, [])

  return (
    <>
      {/* La scène 3D n'est créée qu'une fois tous les fichiers en mémoire :
          elle se monte alors entièrement (toutes les salles), derrière
          l'écran de chargement, sans plus jamais rien télécharger ensuite. */}
      {phase !== 'downloading' && (
        <Canvas className="scene-canvas" shadows dpr={perfFlag('dpr1') ? 1 : [1, 1.25]}>
          <Suspense fallback={null}>
            <Scene />
            {TRAILER_MODE ? <TrailerRig /> : <PlayerController />}
            <SceneWarmup />
            {import.meta.env.DEV && <RenderInfoProbe />}
          </Suspense>
          {import.meta.env.DEV && <PerfMonitor />}
          <CameraFlash />
          <PhotoCapture />
          <InteractionSystem />
          <LookControls />
        </Canvas>
      )}
      {showTouchHud && (
        <>
          <VirtualJoystick />
          <ActionButtons />
          <PauseButton />
        </>
      )}
      <Viewfinder />
      <Gallery />
      <BoardView />
      <DepositResult />
      <PhoneMenu />
      <KeypadView />
      <InteractionPrompt />
      <LockHint />
      <FlashlightHud />
      {import.meta.env.DEV && <MazeMap />}
      <FloorFade />
      <DrownOverlay />
      <CrackOverlay />
      <DeathOverlay />
      <EndScreen />
      <PauseMenu />
      <LoadingScreen />
      <RotateHint />
      {TRAILER_MODE && (
        <Suspense fallback={null}>
          <TrailerOverlay />
        </Suspense>
      )}
    </>
  )
}

export default App
