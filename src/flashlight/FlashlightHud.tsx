import { useEffect, useRef } from 'react'
import { getBattery, hasFlashlight, isBatteryLow, isFlashlightOn, useFlashlightVersion } from './flashlightState'
import { playerPosition } from '../player/playerState'
import { isOnMinus2 } from '../scene/zoneConfig'
import { TRAILER_MODE } from '../trailer/trailerMode'
import './FlashlightHud.css'

// JAUGE DE BATTERIE de la lampe torche, en haut à gauche, dès qu'on a une
// lampe (au niveau -2 seulement : elle ne sert que là). 5 crans + pourcentage ; rouge et clignotante quand elle est
// presque vide. La batterie baisse en continu : on met à jour le texte et
// les crans directement (requestAnimationFrame), sans faire recalculer
// l'affichage par React à chaque image.
const SEGMENTS = 5

export function FlashlightHud() {
  useFlashlightVersion()
  const rootRef = useRef<HTMLDivElement>(null)
  const percentRef = useRef<HTMLSpanElement>(null)
  const segmentRefs = useRef<(HTMLSpanElement | null)[]>([])
  const owned = hasFlashlight()

  useEffect(() => {
    if (!owned) return
    let frame = 0
    const update = () => {
      const battery = getBattery()
      const root = rootRef.current
      if (root) {
        root.style.display = isOnMinus2(playerPosition.x) ? '' : 'none'
        root.classList.toggle('flashlight-hud--low', isBatteryLow())
        root.classList.toggle('flashlight-hud--empty', battery <= 0)
        root.classList.toggle('flashlight-hud--on', isFlashlightOn())
        // Mode tournage : le clignotement (animation CSS, en temps réel) est
        // rejoué sur l'horloge du trailer, même rythme
        if (TRAILER_MODE) {
          const blinking = isBatteryLow() && isFlashlightOn()
          root.style.opacity = blinking && Math.floor(performance.now() / 450) % 2 === 1 ? '0.45' : ''
        }
      }
      if (percentRef.current) percentRef.current.textContent = `${Math.ceil(battery * 100)} %`
      segmentRefs.current.forEach((segment, i) => {
        if (!segment) return
        // Remplissage de ce cran (0 à 1)
        const fill = Math.min(1, Math.max(0, battery * SEGMENTS - i))
        segment.style.opacity = String(0.12 + 0.88 * fill)
      })
      frame = requestAnimationFrame(update)
    }
    update()
    return () => cancelAnimationFrame(frame)
  }, [owned])

  if (!owned) return null
  return (
    <div ref={rootRef} className="flashlight-hud">
      <span className="flashlight-hud__label">LAMPE</span>
      <span className="flashlight-hud__battery">
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span
            key={i}
            className="flashlight-hud__segment"
            ref={(element) => {
              segmentRefs.current[i] = element
            }}
          />
        ))}
      </span>
      <span ref={percentRef} className="flashlight-hud__percent" />
    </div>
  )
}
