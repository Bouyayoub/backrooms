import { useEffect, useState } from 'react'
import { setLoadingPhase, useLoadingState, type LoadingSnapshot } from './loadingState'
import { applyDevWorld } from '../debug/devWorld'
import { applyEndingTest } from '../debug/endingTest'
import { ensureAmbientStarted } from '../audio/soundManager'
import { TRAILER_MODE } from '../trailer/trailerMode'
import { MainMenu } from '../menu/MainMenu'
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

// Développement, départ direct (?start=...) : le menu s'affiche comme
// d'habitude, mais la touche Entrée lance tout de suite la partie
const DEBUG_START = import.meta.env.DEV && new URLSearchParams(window.location.search).has('start')

// Lance la partie. Appelé pendant le geste du joueur (clic/touche), seul
// moment où le navigateur autorise à démarrer un son — d'où le démarrage
// de l'ambiance ici même.
function enterGame() {
  applyDevWorld() // mode dev seulement (TEMPORAIRE)
  void applyEndingTest() // ?start=ending seulement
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

  // Sans menu (tournage), une fois prêt : n'importe quelle touche, ou un
  // clic, lance la partie. Départ de debug : Entrée.
  useEffect(() => {
    if (phase !== 'ready' || !(TRAILER_MODE || DEBUG_START)) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (TRAILER_MODE || e.key === 'Enter') enterGame()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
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

  // Le tournage rejoue l'écran de chargement d'origine, sans image ni menu
  const plain = TRAILER_MODE || snapshot !== undefined

  // Prêt : l'écran d'accueil (aussi pendant son fondu de sortie)
  if (!plain && (phase === 'ready' || phase === 'entered')) {
    return (
      <div
        className={`loading-screen loading-screen--${phase} home`}
        onAnimationEnd={(e) => e.animationName === 'loading-screen-out' && setRemoved(true)}
      >
        <div className="home__panel">
          <p className="loading-screen__overline">— noclip détecté —</p>
          <h1 className="home__title">BACKROOMS</h1>
          <MainMenu onEnter={enterGame} skipConfirm={DEBUG_START} />
        </div>
      </div>
    )
  }

  return (
    <div
      className={`loading-screen loading-screen--${phase}${plain ? '' : ' home'}`}
      onPointerDown={() => phase === 'ready' && plain && enterGame()}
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
