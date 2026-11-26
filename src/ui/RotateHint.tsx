import './RotateHint.css'

// « TOURNE TON TÉLÉPHONE » : le jeu se joue en paysage. Sur iPhone, une page
// ne peut pas bloquer l'orientation (le manifest le demande, iOS l'ignore) :
// en portrait, on couvre l'écran. Tout est décidé en CSS (écran tactile ET
// portrait), rien ne s'affiche sur PC.
export function RotateHint() {
  return (
    <div className="rotate-hint" aria-hidden="true">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
        <rect x="7" y="2.5" width="10" height="19" rx="2" />
        <path d="M11 18.5h2" />
        <path d="M2.5 9a6 6 0 0 1 3-4.5M2.5 9l-.5-2.6M2.5 9l2.4-1" />
      </svg>
      <p>Tourne ton téléphone</p>
      <span>Backrooms se joue en paysage</span>
    </div>
  )
}
