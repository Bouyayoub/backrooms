import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
// Outil de développement : état du joueur pour les tests automatiques
import './debug/playerProbe'

// Outil de développement : aperçu d'une animation (voir debug/AnimationPreview)
const ANIM_PREVIEW = import.meta.env.DEV && new URLSearchParams(window.location.search).has('animpreview')
const AnimationPreview = lazy(() => import('./debug/AnimationPreview').then((m) => ({ default: m.AnimationPreview })))

// Application installable (PWA) : le service worker (public/sw.js) garde le
// code du jeu sur l'appareil. Seulement en version publiée : en
// développement, il servirait d'anciennes copies pendant qu'on code. Pas
// sur itch.io non plus : le jeu y tourne dans un cadre de leur page, on ne
// l'installe pas depuis là (l'installation se fait depuis le site Vercel).
if (import.meta.env.PROD && import.meta.env.MODE !== 'itch' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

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
