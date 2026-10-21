import { useEffect, useState } from 'react'
import { setLoadingPhase, useLoadingState, type LoadingSnapshot } from './loadingState'
import { ensureAmbientStarted } from '../audio/soundManager'
import './LoadingScreen.css'

// Phrases d'ambiance qui défilent pendant l'attente : occupent le joueur et
// installent l'atmosphère avant même la première image du jeu.
const FLAVOR_LINES = [
  'Vous êtes sorti de la réalité au mauvais endroit.',
  'Le bourdonnement des néons ne s’arrête jamais.',
  'La moquette est humide. Ne cherchez pas à savoir pourquoi.',
  'Tous les couloirs se ressemblent. C’est normal.',
  'Si quelque chose vous répond, ne répondez pas.',
  'Comptez vos pas. Puis recomptez-les.',
  'Le flash attire l’attention. Choisissez bien vos photos.',
]
const FLAVOR_INTERVAL_MS = 3800

// Nombre de cases de la barre de progression (style vieil écran de
// terminal, plutôt qu'une barre lisse moderne).
const BAR_SEGMENTS = 28

// Lance la partie. Appelé pendant le geste du joueur (clic/touche), seul
// moment où le navigateur autorise à démarrer un son — d'où le démarrage
// de l'ambiance ici même.
function enterGame() {
  setLoadingPhase('entered')
  ensureAmbientStarted()
}

function formatMegabytes(bytes: number) {
  return (bytes / 1_000_000).toLocaleString('fr-FR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
}

// snapshot : état imposé de l'extérieur au lieu du vrai chargement (le
// trailer rejoue l'écran de chargement, voir trailer/TrailerOverlay.tsx)
type LoadingScreenProps = { snapshot?: LoadingSnapshot }

export function LoadingScreen({ snapshot }: LoadingScreenProps = {}) {
  const live = useLoadingState()
  const { phase, loadedBytes, totalBytes, fromCache } = snapshot ?? live
  const [flavorIndex, setFlavorIndex] = useState(0)
  // Monté encore un court instant après l'entrée, le temps du fondu.
  const [removed, setRemoved] = useState(false)

  useEffect(() => {
    if (phase === 'entered') return
    const id = setInterval(() => setFlavorIndex((i) => (i + 1) % FLAVOR_LINES.length), FLAVOR_INTERVAL_MS)
    return () => clearInterval(id)
  }, [phase])

  // Une fois prêt : n'importe quelle touche (ou clic/tap, voir onPointerDown)
  // lance la partie.
  useEffect(() => {
    if (phase !== 'ready') return
    window.addEventListener('keydown', enterGame)
    return () => window.removeEventListener('keydown', enterGame)
  }, [phase])

  if (removed) return null

  // Téléchargement : 0 → 90 %. Préparation de la scène : les 10 % restants,
  // sans mesure précise possible (on ne sait pas combien de temps prendra
  // la compilation des shaders) — on affiche juste qu'on y est.
  const downloadRatio = totalBytes > 0 ? loadedBytes / totalBytes : 0
  const ratio = phase === 'downloading' ? downloadRatio * 0.9 : phase === 'preparing' ? 0.95 : 1
  const percent = Math.floor(ratio * 100)
  const filledSegments = Math.round(ratio * BAR_SEGMENTS)

  let status: string
  if (phase === 'downloading') {
    status = fromCache
      ? 'Récupération des salles en mémoire locale…'
      : `Téléchargement des salles… ${formatMegabytes(loadedBytes)} / ${formatMegabytes(totalBytes)} Mo`
  } else if (phase === 'preparing') {
    status = 'Allumage des néons…'
  } else {
    status = 'Niveau 0 prêt.'
  }

  return (
    <div
      className={`loading-screen loading-screen--${phase}`}
      onPointerDown={() => phase === 'ready' && enterGame()}
      onAnimationEnd={(e) => e.animationName === 'loading-screen-out' && setRemoved(true)}
    >
      <div className="loading-screen__content">
        <p className="loading-screen__overline">— noclip détecté —</p>
        <h1 className="loading-screen__title">NIVEAU 0</h1>

        <p key={flavorIndex} className="loading-screen__flavor">
          {FLAVOR_LINES[flavorIndex]}
        </p>

        <div
          className="loading-screen__bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          {Array.from({ length: BAR_SEGMENTS }, (_, i) => (
            <span
              key={i}
              className={`loading-screen__segment${i < filledSegments ? ' loading-screen__segment--on' : ''}`}
            />
          ))}
        </div>

        <div className="loading-screen__status">
          <span>{status}</span>
          <span>{percent}%</span>
        </div>

        {(phase === 'ready' || phase === 'entered') && (
          <p className="loading-screen__enter">[ cliquez ou appuyez sur une touche pour entrer ]</p>
        )}
      </div>
    </div>
  )
}
