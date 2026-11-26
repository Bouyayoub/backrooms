import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { ControlsPanel } from './ControlsPanel'
import { SettingsPanel } from './SettingsPanel'
import { CreditsPanel } from './CreditsPanel'
import { getPendingJoin } from './session'
import { readSave, type SaveData } from '../save/saveStore'
import { restoreGame } from '../save/saveGame'
import { OBJECTIVES } from '../board/objectives'
import {
  connectToRoom,
  disconnectFromRoom,
  getConnectionError,
  getConnectionStatus,
  getPresenceCount,
  subscribeConnection,
} from '../network/connection'
import './menu.css'

// MENU D'ACCUEIL, une fois le jeu prêt (voir LoadingScreen) : commencer une
// partie, continuer la sienne, rejoindre celle d'un autre, options, crédits.

type View = 'main' | 'confirm' | 'join' | 'options' | 'controls' | 'credits'

function describeSave(save: SaveData) {
  const date = new Date(save.savedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
  const done = OBJECTIVES.filter((o) => (save.progress[o.id]?.instanceIds.length ?? 0) >= o.required).length
  return `${date} · ${done} / ${OBJECTIVES.length} objets`
}

function JoinPanel({ initialCode, onEnter, onBack }: { initialCode: string | null; onEnter: () => void; onBack: () => void }) {
  const [code, setCode] = useState(initialCode ?? '')
  const status = useSyncExternalStore(subscribeConnection, getConnectionStatus)
  const presence = useSyncExternalStore(subscribeConnection, getPresenceCount)
  const error = useSyncExternalStore(subscribeConnection, getConnectionError)

  useEffect(() => {
    if (initialCode) connectToRoom(initialCode, 'guest')
  }, [initialCode])

  // L'hôte est là : on entre dans sa partie
  const ready = status === 'connected' && presence >= 2
  useEffect(() => {
    if (ready) onEnter()
  }, [ready, onEnter])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = code.trim().toUpperCase()
    if (trimmed) connectToRoom(trimmed, 'guest')
  }
  const cancel = () => {
    disconnectFromRoom()
    onBack()
  }

  return (
    <>
      <h3 className="menu-subtitle">Rejoindre une partie</h3>
      {status === 'connecting' || status === 'connected' ? (
        <p className="menu-text">
          {status === 'connecting'
            ? 'Connexion en cours… (jusqu’à une minute si le serveur dormait)'
            : 'Personne dans cette partie pour l’instant. En attente de l’hôte…'}
        </p>
      ) : (
        <form className="menu-form" onSubmit={submit}>
          <input
            className="menu-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Code de la partie"
            maxLength={8}
            autoFocus
          />
          <button type="submit" className="menu-button" disabled={!code.trim()}>
            Rejoindre
          </button>
          {status === 'error' && <p className="menu-text menu-text--error">{error}</p>}
        </form>
      )}
      <button type="button" className="menu-button menu-button--secondary" onClick={cancel}>
        Annuler
      </button>
    </>
  )
}

// skipConfirm : départ de debug, rien ne sera sauvegardé
export function MainMenu({ onEnter, skipConfirm }: { onEnter: () => void; skipConfirm: boolean }) {
  const [pendingCode, setPendingCode] = useState(getPendingJoin)
  const [view, setView] = useState<View>(pendingCode ? 'join' : 'main')
  // undefined : pas encore lue
  const [save, setSave] = useState<SaveData | null | undefined>(undefined)
  useEffect(() => {
    let cancelled = false
    void readSave().then((data) => {
      if (!cancelled) setSave(data)
    })
    return () => {
      cancelled = true
    }
  }, [])
  const back = () => {
    setPendingCode(null)
    setView('main')
  }

  const resume = () => {
    if (!save) return
    restoreGame(save)
    onEnter()
  }

  if (view === 'options') return <SettingsPanel onBack={back} onControls={() => setView('controls')} devToggle />
  if (view === 'controls') return <ControlsPanel onBack={() => setView('options')} />
  if (view === 'credits') return <CreditsPanel onBack={back} />
  if (view === 'join') return <JoinPanel initialCode={pendingCode} onEnter={onEnter} onBack={back} />
  if (view === 'confirm') {
    return (
      <>
        <p className="menu-text">Une partie est déjà sauvegardée. En commencer une nouvelle l'effacera.</p>
        <button type="button" className="menu-button" onClick={onEnter}>
          Commencer quand même
        </button>
        <button type="button" className="menu-button menu-button--secondary" onClick={back}>
          Annuler
        </button>
      </>
    )
  }
  return (
    <>
      <button
        type="button"
        className="menu-button"
        disabled={save === undefined}
        onClick={() => (save && !skipConfirm ? setView('confirm') : onEnter())}
      >
        Nouvelle partie
      </button>
      <button type="button" className="menu-button" disabled={!save} onClick={resume}>
        Continuer
        <span className="menu-button-detail">{save ? describeSave(save) : 'Aucune partie sauvegardée'}</span>
      </button>
      <button type="button" className="menu-button" onClick={() => setView('join')}>
        Rejoindre une partie
      </button>
      <button type="button" className="menu-button" onClick={() => setView('options')}>
        Options
      </button>
      <button type="button" className="menu-button" onClick={() => setView('credits')}>
        Crédits
      </button>
    </>
  )
}
