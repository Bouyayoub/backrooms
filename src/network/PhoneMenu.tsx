import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { closePhoneMenu, isPhoneMenuOpen, subscribePhoneMenu } from './phoneState'
import {
  connectToRoom,
  disconnectFromRoom,
  getConnectionError,
  getConnectionRole,
  getConnectionStatus,
  getPresenceCount,
  getRoomCode,
  subscribeConnection,
} from './connection'
import { generateRoomCode } from './roomCode'
import './PhoneMenu.css'

function MenuChoices({ onHost, onJoin }: { onHost: () => void; onJoin: () => void }) {
  return (
    <div className="phone-choices">
      <button type="button" className="phone-button" onClick={onHost}>
        Appeler du renfort
      </button>
      <button type="button" className="phone-button" onClick={onJoin}>
        Rejoindre une partie
      </button>
    </div>
  )
}

function JoinForm({
  onSubmit,
  onBack,
}: {
  onSubmit: (code: string) => void
  onBack: () => void
}) {
  const [code, setCode] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = code.trim().toUpperCase()
    if (trimmed) onSubmit(trimmed)
  }

  return (
    <form className="phone-join" onSubmit={submit}>
      <input
        className="phone-input"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Code de la partie"
        maxLength={8}
        autoFocus
      />
      <button type="submit" className="phone-button" disabled={!code.trim()}>
        Rejoindre
      </button>
      <button type="button" className="phone-button phone-button--secondary" onClick={onBack}>
        Retour
      </button>
    </form>
  )
}

function StatusPanel({ onCancel }: { onCancel: () => void }) {
  const status = useSyncExternalStore(subscribeConnection, getConnectionStatus)
  const roomCode = useSyncExternalStore(subscribeConnection, getRoomCode)
  const role = useSyncExternalStore(subscribeConnection, getConnectionRole)
  const presenceCount = useSyncExternalStore(subscribeConnection, getPresenceCount)
  const error = useSyncExternalStore(subscribeConnection, getConnectionError)
  const partnerConnected = presenceCount >= 2

  return (
    <div className="phone-status">
      {roomCode && (
        <p className="phone-code">
          Code : <strong>{roomCode}</strong>
        </p>
      )}

      {status === 'connecting' && <p className="phone-message">Connexion en cours…</p>}
      {status === 'connected' && !partnerConnected && (
        <p className="phone-message">
          {role === 'host' ? 'En attente de renfort…' : "En attente de l'hôte…"}
        </p>
      )}
      {status === 'connected' && partnerConnected && (
        <p className="phone-message phone-message--ok">Connecté à deux !</p>
      )}
      {status === 'error' && <p className="phone-message phone-message--error">{error}</p>}

      <button type="button" className="phone-button phone-button--secondary" onClick={onCancel}>
        {status === 'connecting' ? 'Annuler' : 'Se déconnecter'}
      </button>
    </div>
  )
}

function PhoneScreen() {
  const [view, setView] = useState<'menu' | 'join'>('menu')
  const status = useSyncExternalStore(subscribeConnection, getConnectionStatus)
  const connected = status !== 'idle'

  const handleHost = () => connectToRoom(generateRoomCode(), 'host')
  const handleJoin = (code: string) => connectToRoom(code, 'guest')

  return (
    <div className="phone-menu">
      <header className="phone-header">
        <h2 className="phone-title">Téléphone</h2>
        <button type="button" className="phone-close" aria-label="Fermer" onClick={closePhoneMenu}>
          ×
        </button>
      </header>

      {connected ? (
        <StatusPanel onCancel={disconnectFromRoom} />
      ) : view === 'menu' ? (
        <MenuChoices onHost={handleHost} onJoin={() => setView('join')} />
      ) : (
        <JoinForm onSubmit={handleJoin} onBack={() => setView('menu')} />
      )}
    </div>
  )
}

export function PhoneMenu() {
  const open = useSyncExternalStore(subscribePhoneMenu, isPhoneMenuOpen)
  return open ? <PhoneScreen /> : null
}
