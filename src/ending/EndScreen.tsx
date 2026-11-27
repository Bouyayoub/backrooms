import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react'
import { closeEnding, getEnding, subscribeEnding } from './endingState'
import { leaveToJoin } from '../menu/session'
import { getProgress } from '../board/objectiveProgress'
import { FLOORS, OBJECTIVES, type Floor } from '../board/objectives'
import { playBoardPin, playRadioStatic, playStampThud } from '../audio/soundManager'
import './EndScreen.css'

// ÉCRAN DE FIN : la cinématique (voile qui vacille, noir) puis le dossier
// d'expédition. Le déroulé dans le temps est dans endingState.

const RADIO_LINE = '> RELEVÉS REÇUS. NIVEAU SUIVANT SIGNALÉ.'
const TYPE_MS = 38 // par lettre

const FILE_FLOORS: { floor: Floor; name: string }[] = [
  { floor: 0, name: 'Niveau 0' },
  { floor: -1, name: 'Niveau -1' },
  { floor: -2, name: 'Niveau -2' },
]

// Étapes du dossier (ms depuis son apparition) : chacune montre un élément
// de plus. Le joueur peut tout afficher d'un clic.
const STEPS = [
  2000, // 1 : la fiche
  2600, // 2-4 : les trois niveaux, un par un
  3100,
  3600,
  4300, // 5 : le tampon COMPLET
  4900, // 6 : les photos
  6000, // 7 : le message
  6600, // 8 : les boutons
]
const DONE = STEPS.length
const POLAROID_STAGGER_MS = 180

// Les photos du dossier : celle du dernier dépôt d'abord, puis de quoi
// représenter chaque niveau (5 au plus)
function pickPhotos(lastObjectives: string[]) {
  const progress = getProgress()
  const withPhoto = OBJECTIVES.filter((objective) => progress[objective.id]?.photoUrl)
  const picked: string[] = []
  const take = (id: string) => {
    if (picked.length < 5 && !picked.includes(id)) picked.push(id)
  }
  lastObjectives.forEach((id) => withPhoto.some((o) => o.id === id) && take(id))
  // Ensuite à tour de rôle dans chaque niveau, dans un ordre mélangé
  const shuffled = [...withPhoto].sort(() => Math.random() - 0.5)
  for (let round = 0; round < 5; round++) {
    FLOORS.forEach((floor) => {
      const next = shuffled.find((o) => o.floor === floor && !picked.includes(o.id))
      if (next) take(next.id)
    })
  }
  return picked.map((id) => progress[id].photoUrl as string)
}

function JoinForm({ onCancel }: { onCancel: () => void }) {
  const [code, setCode] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = code.trim().toUpperCase()
    if (trimmed) void leaveToJoin(trimmed)
  }
  return (
    <form className="ending-join" onSubmit={submit}>
      <p className="ending-join-hint">Un autre scientifique attend de l'aide : entrez le code de son expédition.</p>
      <input
        className="menu-input"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Code"
        maxLength={8}
        autoFocus
      />
      <div className="ending-join-actions">
        <button type="submit" className="menu-button" disabled={!code.trim()}>
          Partir
        </button>
        <button type="button" className="menu-button menu-button--secondary" onClick={onCancel}>
          Retour
        </button>
      </div>
    </form>
  )
}

function Dossier({ lastObjectives, replay }: { lastObjectives: string[]; replay: boolean }) {
  const [step, setStep] = useState(replay ? DONE : 0)
  const [typed, setTyped] = useState(replay ? RADIO_LINE.length : 0)
  const [joining, setJoining] = useState(false)
  const photos = useMemo(() => pickPhotos(lastObjectives), [lastObjectives])
  const done = step >= DONE

  // La transmission s'écrit lettre par lettre, sur un grésillement
  useEffect(() => {
    if (replay) return
    playRadioStatic(0.55, (RADIO_LINE.length * TYPE_MS) / 1000 + 0.5)
    const id = window.setInterval(() => {
      setTyped((count) => {
        if (count + 1 >= RADIO_LINE.length) window.clearInterval(id)
        return count + 1
      })
    }, TYPE_MS)
    return () => window.clearInterval(id)
  }, [replay])

  // Chaque étape au moment prévu, avec son bruit
  useEffect(() => {
    if (replay) return
    const timers = STEPS.map((at, index) =>
      window.setTimeout(() => {
        setStep((current) => Math.max(current, index + 1))
        if (index >= 1 && index <= 3) playBoardPin(0.45)
        if (index === 4) playStampThud()
      }, at),
    )
    return () => timers.forEach((id) => window.clearTimeout(id))
  }, [replay])

  // Un clic pendant le déroulé : tout s'affiche
  const skip = () => {
    if (done) return
    setStep(DONE)
    setTyped(RADIO_LINE.length)
  }

  const total = OBJECTIVES.length
  return (
    <div className="ending-stage" onPointerDown={skip}>
      <p className="ending-radio" aria-label={RADIO_LINE}>
        {RADIO_LINE.slice(0, typed)}
        <span className="ending-caret" />
      </p>

      <div className="ending-main">
        <div className="ending-desk">
          {step >= 1 && (
            <article className="ending-file">
              <header className="ending-file-header">
                <span>Relevé d'expédition</span>
                <span>N° {String(total).padStart(3, '0')}</span>
              </header>
              <ul className="ending-file-floors">
                {FILE_FLOORS.map(({ floor, name }, index) => (
                  <li key={floor} className={step >= 2 + index ? 'is-shown' : ''}>
                    <span className="ending-file-name">{name}</span>
                    <span className="ending-file-dots" />
                    <span className="ending-file-check">✓ cartographié</span>
                  </li>
                ))}
              </ul>
              <footer className="ending-file-footer">
                {total} / {total} objets photographiés
              </footer>
              {step >= 5 && <div className="ending-stamp">Complet</div>}
            </article>
          )}
          {step >= 6 &&
            photos.map((url, index) => (
              <img
                key={url}
                className={`ending-polaroid ending-polaroid--${index}`}
                style={{ animationDelay: replay ? '0ms' : `${index * POLAROID_STAGGER_MS}ms` }}
                src={url}
                alt=""
                draggable={false}
              />
            ))}
        </div>

        <div className="ending-side">
          {step >= 7 && (
            <div className="ending-message">
              <h2>Ces Backrooms sont cartographiées.</h2>
              <p>D'autres ne le sont pas encore.</p>
            </div>
          )}
          {step >= 8 &&
            (joining ? (
              <JoinForm onCancel={() => setJoining(false)} />
            ) : (
              <div className="ending-actions">
                <button type="button" className="menu-button" onClick={() => setJoining(true)}>
                  Rejoindre une autre expédition
                </button>
                <button type="button" className="menu-button menu-button--secondary" onClick={closeEnding}>
                  Continuer d'explorer
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}

export function EndScreen() {
  const { phase, lastObjectives, replay } = useSyncExternalStore(subscribeEnding, getEnding)
  // Ces phases se jouent sur le tableau lui-même (voir BoardView)
  if (phase === 'idle' || phase === 'pin' || phase === 'mapped') return null
  if (phase === 'hum') return <div className="ending-flicker" />
  if (phase === 'black') return <div className="ending-black" />
  return (
    <div className="ending-black">
      <Dossier lastObjectives={lastObjectives} replay={replay} />
    </div>
  )
}
