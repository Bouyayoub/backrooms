import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { closeKeypad, isKeypadOpen, submitElevatorCode, subscribeElevator } from '../gameplay/elevatorState'
import { CODE_LENGTH, KEYPAD_CHARS } from '../gameplay/elevatorCode'
import { playKeypadBeep, playKeypadError } from '../audio/soundManager'
import './KeypadView.css'

// Vue rapprochée du clavier de l'ascenseur (énigme 10) : afficheur de
// CODE_LENGTH cases, une touche par caractère possible, Effacer et Valider.
// Ouverte en surimpression comme le tableau d'objectifs ; le joueur est
// immobile pendant ce temps (voir PlayerController).
//
// Saisie au clavier aussi : pendant que la vue est ouverte, elle capte
// TOUTES les touches avant le reste du jeu (écouteur en phase de capture sur
// window, puis stopPropagation). Sinon taper "E" interagirait, "A" sortirait
// l'appareil photo, "Z" ferait avancer, et un chiffre déclencherait une
// touche de debug.

type Status = 'idle' | 'error' | 'success'

// Délais avant d'effacer une mauvaise saisie / de fermer après la bonne
const ERROR_DELAY_MS = 900
const SUCCESS_DELAY_MS = 1200

function KeypadScreen() {
  const [entry, setEntry] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const typeChar = (char: string) => {
    if (status !== 'idle' || entry.length >= CODE_LENGTH) return
    playKeypadBeep()
    setEntry(entry + char)
  }

  const erase = () => {
    if (status !== 'idle') return
    setEntry(entry.slice(0, -1))
  }

  const validate = () => {
    if (status !== 'idle' || entry.length < CODE_LENGTH) return
    if (submitElevatorCode(entry)) {
      setStatus('success')
      timer.current = window.setTimeout(closeKeypad, SUCCESS_DELAY_MS)
      return
    }
    playKeypadError()
    setStatus('error')
    timer.current = window.setTimeout(() => {
      setEntry('')
      setStatus('idle')
    }, ERROR_DELAY_MS)
  }

  // Les actions de la dernière image, pour l'écouteur clavier installé une
  // seule fois
  const actions = useRef({ typeChar, erase, validate })
  useEffect(() => {
    actions.current = { typeChar, erase, validate }
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      e.stopPropagation()
      // Entrée/Espace "cliqueraient" aussi la dernière touche cliquée à la
      // souris, qui garde le focus
      if (e.key === 'Enter' || e.key === ' ') e.preventDefault()
      if (e.repeat) return
      if (e.key === 'Escape') closeKeypad()
      else if (e.key === 'Backspace') actions.current.erase()
      else if (e.key === 'Enter') actions.current.validate()
      else {
        const char = e.key.toUpperCase()
        if (char.length === 1 && KEYPAD_CHARS.includes(char)) actions.current.typeChar(char)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <div className="keypad-view">
      <div className="keypad-panel">
        <header className="keypad-header">
          <h2 className="keypad-title">Ascenseur</h2>
          <button type="button" className="keypad-close" aria-label="Fermer le clavier" onClick={closeKeypad}>
            ×
          </button>
        </header>

        <div className={`keypad-display keypad-display--${status}`}>
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <span key={i} className="keypad-slot">
              {entry[i] ?? '_'}
            </span>
          ))}
        </div>
        <p className="keypad-message">
          {status === 'error' ? 'CODE INCORRECT' : status === 'success' ? 'ACCÈS AUTORISÉ' : 'Entrez le code'}
        </p>

        <div className="keypad-keys">
          {[...KEYPAD_CHARS].map((char) => (
            <button key={char} type="button" className="keypad-key" onClick={() => typeChar(char)}>
              {char}
            </button>
          ))}
        </div>

        <div className="keypad-actions">
          <button type="button" className="keypad-action" onClick={erase}>
            Effacer
          </button>
          <button
            type="button"
            className="keypad-action keypad-action--validate"
            disabled={entry.length < CODE_LENGTH}
            onClick={validate}
          >
            Valider
          </button>
        </div>
      </div>
    </div>
  )
}

export function KeypadView() {
  const open = useSyncExternalStore(subscribeElevator, isKeypadOpen)
  return open ? <KeypadScreen /> : null
}
