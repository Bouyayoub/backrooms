import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  closeDepositResult,
  getDepositResult,
  subscribeDeposit,
  type DepositItem,
} from './deposit'
import type { DetectedItem } from '../photo/objectDetection'
import { OBJECTIVES } from './objectives'
import './DepositResult.css'

const FIRST_REVEAL_DELAY_MS = 400
const REVEAL_INTERVAL_MS = 1500

function objectiveName(id: string) {
  return OBJECTIVES.find((objective) => objective.id === id)?.name ?? id
}

// "Ours en peluche, Panneau stop ×2"
function describe(items: DetectedItem[]) {
  const counts = new Map<string, number>()
  items.forEach(({ objectiveId }) => counts.set(objectiveId, (counts.get(objectiveId) ?? 0) + 1))
  return [...counts]
    .map(([id, count]) => (count > 1 ? `${objectiveName(id)} ×${count}` : objectiveName(id)))
    .join(', ')
}

function DepositCard({ item }: { item: DepositItem }) {
  const validated = item.validated.length > 0

  let label: string
  let detail: string
  if (validated) {
    label = 'Validée'
    detail = describe(item.validated)
    if (item.duplicates.length > 0) detail += ` · déjà validé : ${describe(item.duplicates)}`
  } else if (item.duplicates.length > 0) {
    label = 'Déjà validé'
    detail = `${describe(item.duplicates)} · photo détruite`
  } else {
    label = 'Aucun objectif'
    detail = 'Photo détruite'
  }

  return (
    <li className={`deposit-card${validated ? '' : ' deposit-card--rejected'}`}>
      <img src={item.photo.url} alt="" draggable={false} />
      <div className={`deposit-verdict${validated ? ' deposit-verdict--ok' : ''}`}>
        <span className="deposit-verdict-label">{label}</span>
        <span className="deposit-verdict-detail">{detail}</span>
      </div>
    </li>
  )
}

function ResultScreen({ items }: { items: DepositItem[] }) {
  const [revealed, setRevealed] = useState(0)
  const listEnd = useRef<HTMLLIElement>(null)
  const done = revealed >= items.length

  // Une nouvelle photo apparaît à intervalle régulier
  useEffect(() => {
    if (done) return
    const delay = revealed === 0 ? FIRST_REVEAL_DELAY_MS : REVEAL_INTERVAL_MS
    const timer = setTimeout(() => setRevealed((count) => count + 1), delay)
    return () => clearTimeout(timer)
  }, [revealed, done])

  // Garde la dernière photo visible quand la liste dépasse l'écran
  useEffect(() => {
    listEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [revealed])

  const validatedCount = items.filter((item) => item.validated.length > 0).length
  const destroyedCount = items.length - validatedCount

  return (
    <div className="deposit-result">
      <header className="deposit-header">
        <h2 className="deposit-title">Résultat du dépôt</h2>
      </header>

      <ul className="deposit-list">
        {items.slice(0, revealed).map((item) => (
          <DepositCard key={item.photo.id} item={item} />
        ))}
        <li ref={listEnd} aria-hidden />
      </ul>

      <footer className="deposit-footer">
        {done && (
          <p className="deposit-summary">
            {validatedCount} validée{validatedCount > 1 ? 's' : ''} · {destroyedCount} détruite
            {destroyedCount > 1 ? 's' : ''}
          </p>
        )}
        <button
          type="button"
          className="deposit-button"
          onClick={done ? closeDepositResult : () => setRevealed(items.length)}
        >
          {done ? 'Continuer' : 'Passer'}
        </button>
      </footer>
    </div>
  )
}

export function DepositResult() {
  const items = useSyncExternalStore(subscribeDeposit, getDepositResult)
  return items ? <ResultScreen items={items} /> : null
}
