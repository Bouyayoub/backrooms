import { useEffect, useState } from 'react'
import { ACTIONS, RESERVED_CODES, resetBindings, setBinding, useKeyLabel, type ActionId } from '../input/bindings'
import { HAS_MOUSE } from '../input/pointerLock'

// RÉCAPITULATIF DES TOUCHES : un clic sur une touche permet de la changer
// (la prochaine touche ou le prochain bouton de souris pressé la remplace ;
// Échap annule). Deux actions ne peuvent pas partager une touche : elles
// échangent les leurs.

function Row({ id, name, waiting, onPick }: { id: ActionId; name: string; waiting: boolean; onPick: () => void }) {
  const label = useKeyLabel(id)
  return (
    <li className="controls-row">
      <span>{name}</span>
      <button type="button" className={`controls-key${waiting ? ' controls-key--waiting' : ''}`} onClick={onPick}>
        {waiting ? 'Appuyez…' : label}
      </button>
    </li>
  )
}

export function ControlsPanel({ onBack }: { onBack: () => void }) {
  const [waiting, setWaiting] = useState<ActionId | null>(null)

  useEffect(() => {
    if (!waiting) return
    // Phase de capture : la touche ne doit rien faire d'autre
    const assign = (code: string) => {
      if (!RESERVED_CODES.includes(code)) setBinding(waiting, code)
      setWaiting(null)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) assign(e.code)
    }
    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      assign(`Mouse${e.button}`)
    }
    // Le clic qui suit le bouton gauche ne doit pas rappuyer sur la touche
    const swallow = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('contextmenu', swallow, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('mousedown', onMouseDown, true)
      // Après la fin du geste en cours
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => {
        window.removeEventListener('click', swallow, true)
        window.removeEventListener('contextmenu', swallow, true)
      }, 300)
    }
  }, [waiting])

  return (
    <>
      <h3 className="menu-subtitle">Commandes</h3>
      {!HAS_MOUSE && <p className="menu-text">Sur téléphone, tout se joue avec les boutons de l'écran.</p>}
      <ul className="controls-list">
        {ACTIONS.map(({ id, name }) => (
          <Row key={id} id={id} name={name} waiting={waiting === id} onPick={() => setWaiting(id)} />
        ))}
        <li className="controls-row">
          <span>Regarder</span>
          <span className="controls-fixed">Souris</span>
        </li>
        <li className="controls-row">
          <span>Menu pause</span>
          <span className="controls-fixed">Échap</span>
        </li>
      </ul>
      <p className="menu-text menu-text--small">Cliquez sur une touche pour la changer.</p>
      <button type="button" className="menu-button menu-button--secondary" onClick={resetBindings}>
        Touches par défaut
      </button>
      <button type="button" className="menu-button" onClick={onBack}>
        Retour
      </button>
    </>
  )
}
