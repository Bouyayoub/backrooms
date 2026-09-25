import { useSyncExternalStore } from 'react'
import { getFocusedInteractable, subscribeInteraction } from './interactionState'
import './InteractionPrompt.css'

export function InteractionPrompt() {
  const focused = useSyncExternalStore(subscribeInteraction, getFocusedInteractable)
  if (!focused) return null

  return (
    <div className="interaction-prompt">
      <span className="interaction-key">E</span>
      {focused.label}
    </div>
  )
}
