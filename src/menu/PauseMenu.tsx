import { useState, useSyncExternalStore } from 'react'
import { closePause, isPauseOpen, subscribePause } from './pauseState'
import { ControlsPanel } from './ControlsPanel'
import { SettingsPanel } from './SettingsPanel'
import { leaveToMenu } from './session'
import { canSave, saveGame } from '../save/saveGame'
import { hasJoinedOther } from '../network/connection'
import './menu.css'

type View = 'main' | 'settings' | 'controls'

function Pause() {
  const [view, setView] = useState<View>('main')
  const [saved, setSaved] = useState<'idle' | 'ok' | 'failed'>('idle')
  const back = () => setView('main')

  return (
    <div className="menu-overlay">
      <div className="menu-panel">
        {view === 'settings' && <SettingsPanel onBack={back} />}
        {view === 'controls' && <ControlsPanel onBack={back} />}
        {view === 'main' && (
          <>
            <h2 className="menu-title">Pause</h2>
            <p className="menu-text menu-text--small">Le monde continue derrière ce menu.</p>
            <button type="button" className="menu-button" onClick={closePause}>
              Reprendre
            </button>
            {hasJoinedOther() ? (
              <p className="menu-text menu-text--small">
                Vous êtes dans la partie d'un autre joueur : c'est chez lui qu'elle est sauvegardée.
              </p>
            ) : (
              <button
                type="button"
                className="menu-button"
                disabled={!canSave()}
                onClick={() => void saveGame().then((ok) => setSaved(ok ? 'ok' : 'failed'))}
              >
                {saved === 'ok' ? 'Partie sauvegardée' : saved === 'failed' ? 'Échec de la sauvegarde' : 'Sauvegarder'}
              </button>
            )}
            <button type="button" className="menu-button" onClick={() => setView('settings')}>
              Options
            </button>
            <button type="button" className="menu-button" onClick={() => setView('controls')}>
              Commandes
            </button>
            <button type="button" className="menu-button menu-button--secondary" onClick={() => void leaveToMenu()}>
              Menu principal
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export function PauseMenu() {
  const open = useSyncExternalStore(subscribePause, isPauseOpen)
  return open ? <Pause /> : null
}
