import { useSyncExternalStore } from 'react'
import { getFocusedInteractable, subscribeInteraction } from './interactionState'
import { useKeyLabel } from '../input/bindings'
import './InteractionPrompt.css'

export function InteractionPrompt() {
  const focused = useSyncExternalStore(subscribeInteraction, getFocusedInteractable)
  const key = useKeyLabel('interact')
  if (!focused) return null

  return (
    <div className="interaction-prompt">
      <span className="interaction-key">{key}</span>
      {focused.label}
    </div>
  )
}
