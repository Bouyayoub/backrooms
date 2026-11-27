import { useEffect, useRef, useSyncExternalStore } from 'react'
import { closeBoard, getBoardFloor, subscribeBoard } from './boardState'
import {
  getFoundCount,
  getProgress,
  subscribeProgress,
  type ObjectiveProgress,
} from './objectiveProgress'
import { FLOOR_NAMES, objectivesOf, type Floor, type ObjectiveDefinition } from './objectives'
import { depositPhotos } from './deposit'
import { getPhotos, subscribePhotos } from '../photo/photoStore'
import { getEnding, subscribeEnding } from '../ending/endingState'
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
  const found = getFoundCount(progress)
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

function BoardScreen({ floor }: { floor: Floor }) {
  const objectives = objectivesOf(floor)
  const progress = useSyncExternalStore(subscribeProgress, getProgress)
  const photoCount = useSyncExternalStore(subscribePhotos, () => getPhotos().length)
  const completedCount = objectives.filter(
    (o) => getFoundCount(progress[o.id]) >= o.required,
  ).length
  const floorDone = objectives.length > 0 && completedCount === objectives.length
  // Étage ou jeu terminé : la dernière photo se punaise ; pour un étage,
  // « Cartographié » est tamponné, pour la fin du jeu le tableau complet
  // recule (voir ending/endingState)
  const ending = useSyncExternalStore(subscribeEnding, getEnding)
  const endingOn = ending.phase !== 'idle'
  const finalRow = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (ending.phase === 'pin') finalRow.current?.scrollIntoView({ block: 'center' })
  }, [ending.phase])
  const viewClass = !endingOn ? '' : ending.partial ? ' board-view--floor-done' : ' board-view--ending'

  return (
    <div className={`board-view${viewClass}`}>
      <header className="board-header">
        <h2 className="board-title">{FLOOR_NAMES[floor]}</h2>
        <span className="board-summary">
          {completedCount} / {objectives.length}
          {/* Mention gardée une fois l'étage terminé (cachée pendant la punaise) */}
          {floorDone && !(ending.partial && ending.phase === 'pin') && (
            <span className="board-mapped">✓ Cartographié</span>
          )}
        </span>
        <button type="button" className="board-close" aria-label="Fermer le tableau" onClick={closeBoard}>
          ×
        </button>
      </header>

      <ul className="board-list">
        {objectives.length === 0 && <li className="board-empty">Aucun objet à trouver à cet étage pour l'instant.</li>}
        {objectives.map((objective) => {
          const objectiveProgress = progress[objective.id]
          const complete = getFoundCount(objectiveProgress) >= objective.required
          const final = endingOn && ending.lastObjectives.includes(objective.id)
          return (
            <li
              key={objective.id}
              ref={final ? finalRow : undefined}
              className={`board-row${complete ? ' board-row--complete' : ''}${final ? ' board-row--final' : ''}`}
            >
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

      {ending.partial && ending.phase === 'mapped' && (
        <div className="board-stamp">
          <span>{FLOOR_NAMES[floor]}</span>
          Cartographié
        </div>
      )}

      <footer className="board-footer">
        <button
          type="button"
          className="board-deposit"
          disabled={photoCount === 0}
          onClick={() => depositPhotos(floor)}
        >
          {photoCount === 0 ? 'Aucune photo à déposer' : `Déposer mes photos (${photoCount})`}
        </button>
      </footer>
    </div>
  )
}

export function BoardView() {
  const floor = useSyncExternalStore(subscribeBoard, getBoardFloor)
  return floor !== null ? <BoardScreen floor={floor} /> : null
}
