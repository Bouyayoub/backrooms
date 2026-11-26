import { DEV_MODE } from './devFlag'

// Rappel discret, en haut au centre, que le mode dev est actif
// (TEMPORAIRE, voir devFlag.ts)
export function DevBadge() {
  if (!DEV_MODE) return null
  return (
    <div
      style={{
        position: 'fixed',
        top: 6,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 999,
        padding: '2px 8px',
        border: '1px solid rgba(232, 223, 168, 0.45)',
        background: 'rgba(10, 8, 3, 0.6)',
        color: '#e8dfa8',
        font: '11px ui-monospace, Consolas, monospace',
        letterSpacing: '0.1em',
        pointerEvents: 'none',
      }}
    >
      MODE DEV
    </div>
  )
}
