import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { closeEnding, isEndingShown, subscribeEnding } from './endingState'
import { leaveToJoin } from '../menu/session'
import '../menu/menu.css'

function Ending() {
  const [code, setCode] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = code.trim().toUpperCase()
    if (trimmed) void leaveToJoin(trimmed)
  }
  return (
    <div className="menu-overlay menu-overlay--opaque">
      <div className="menu-panel">
        <p className="menu-overline">— exploration terminée —</p>
        <h2 className="menu-title">Vous avez fini d'explorer les Backrooms</h2>
        <p className="menu-text">
          Tous les objets des trois étages ont été photographiés et rapportés. Vos relevés sont complets.
        </p>
        <p className="menu-text">
          D'autres scientifiques ont besoin d'aide : avec le code de leur partie, vous pouvez partir les rejoindre.
        </p>
        <form className="menu-form" onSubmit={submit}>
          <input
            className="menu-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Code de la partie"
            maxLength={8}
          />
          <button type="submit" className="menu-button" disabled={!code.trim()}>
            Partir les aider
          </button>
        </form>
        <button type="button" className="menu-button menu-button--secondary" onClick={closeEnding}>
          Rester explorer cette partie
        </button>
      </div>
    </div>
  )
}

export function EndScreen() {
  const shown = useSyncExternalStore(subscribeEnding, isEndingShown)
  return shown ? <Ending /> : null
}
