import { useSyncExternalStore } from 'react'
import { closeBoard, isBoardOpen, subscribeBoard } from './boardState'
import { getProgress, subscribeProgress, type ObjectiveProgress } from './objectiveProgress'
import { OBJECTIVES, type ObjectiveDefinition } from './objectives'
import './BoardView.css'

// L'emplacement à gauche de chaque objectif : "?" tant que rien n'a été
// trouvé, "n/N" quand il en manque, la photo une fois l'objectif complet.
function ObjectiveSlot({
  objective,
  progress,
}: {
  objective: ObjectiveDefinition
  progress: ObjectiveProgress | undefined
}) {
  const found = progress?.found ?? 0
  const complete = found >= objective.required

  if (complete && progress?.photoUrl) {
    return <img className="board-slot-photo" src={progress.photoUrl} alt={objective.name} draggable={false} />
  }
  if (complete) return <span className="board-slot-text board-slot-check">✓</span>
  if (found > 0) {
    return (
      <span className="board-slot-text board-slot-count">
        {found}/{objective.required}
      </span>
    )
  }
  return <span className="board-slot-text board-slot-unknown">?</span>
}

function BoardScreen() {
  const progress = useSyncExternalStore(subscribeProgress, getProgress)
  const completedCount = OBJECTIVES.filter((o) => (progress[o.id]?.found ?? 0) >= o.required).length

  return (
    <div className="board-view">
      <header className="board-header">
        <h2 className="board-title">Tableau d'objectifs</h2>
        <span className="board-summary">
          {completedCount} / {OBJECTIVES.length}
        </span>
        <button type="button" className="board-close" aria-label="Fermer le tableau" onClick={closeBoard}>
          ×
        </button>
      </header>

      <ul className="board-list">
        {OBJECTIVES.map((objective) => {
          const objectiveProgress = progress[objective.id]
          const complete = (objectiveProgress?.found ?? 0) >= objective.required
          return (
            <li key={objective.id} className={`board-row${complete ? ' board-row--complete' : ''}`}>
              <div className="board-slot">
                <ObjectiveSlot objective={objective} progress={objectiveProgress} />
              </div>
              <div className="board-row-info">
                <span className="board-row-name">{objective.name}</span>
                <span className="board-row-quantity">À photographier : {objective.required}</span>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function BoardView() {
  const open = useSyncExternalStore(subscribeBoard, isBoardOpen)
  return open ? <BoardScreen /> : null
}
