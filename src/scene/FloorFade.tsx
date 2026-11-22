import { useEffect, useRef } from 'react'
import { stepFloorTransition } from './floorTransition'

// Écran noir du passage d'un étage à l'autre (voir floorTransition), par-
// dessus la scène. Toujours monté, invisible hors passage ; son opacité est
// réglée à chaque image sans re-render React.
export function FloorFade() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const opacity = stepFloorTransition()
      const div = ref.current
      if (!div) return
      div.style.opacity = String(opacity)
      div.style.display = opacity > 0 ? 'block' : 'none'
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <div
      ref={ref}
      style={{ position: 'fixed', inset: 0, zIndex: 48, background: '#000', pointerEvents: 'none', display: 'none', opacity: 0 }}
    />
  )
}
