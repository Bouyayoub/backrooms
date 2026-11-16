import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
// Outil de développement : état du joueur pour les tests automatiques
import './debug/playerProbe'

// Outil de développement : aperçu d'une animation (voir debug/AnimationPreview)
const ANIM_PREVIEW = import.meta.env.DEV && new URLSearchParams(window.location.search).has('animpreview')
const AnimationPreview = lazy(() => import('./debug/AnimationPreview').then((m) => ({ default: m.AnimationPreview })))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {ANIM_PREVIEW ? (
      <Suspense fallback={null}>
        <AnimationPreview />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
