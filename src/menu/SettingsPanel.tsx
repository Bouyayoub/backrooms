import { updateSettings, useSettings } from '../settings/settings'
import { HAS_MOUSE } from '../input/pointerLock'
import { DEV_MODE, setDevMode } from '../debug/devFlag'

// OPTIONS : volume général, vitesse du regard, et les touches (depuis
// l'accueil ; le menu pause y va directement). `devToggle` : bouton du mode
// dev (TEMPORAIRE, accueil seulement : il recharge la page)
export function SettingsPanel({ onBack, onControls, devToggle }: { onBack: () => void; onControls?: () => void; devToggle?: boolean }) {
  const { volume, sensitivity } = useSettings()
  return (
    <>
      <h3 className="menu-subtitle">Options</h3>
      <label className="menu-slider">
        <span>Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          onChange={(e) => updateSettings({ volume: Number(e.target.value) / 100 })}
        />
        <span className="menu-slider-value">{Math.round(volume * 100)} %</span>
      </label>
      <label className="menu-slider">
        <span>{HAS_MOUSE ? 'Vitesse de la souris' : 'Vitesse du regard'}</span>
        <input
          type="range"
          min={20}
          max={300}
          step={5}
          value={Math.round(sensitivity * 100)}
          onChange={(e) => updateSettings({ sensitivity: Number(e.target.value) / 100 })}
        />
        <span className="menu-slider-value">{Math.round(sensitivity * 100)} %</span>
      </label>
      {onControls && (
        <button type="button" className="menu-button" onClick={onControls}>
          Commandes
        </button>
      )}
      {devToggle && (
        <button type="button" className="menu-button" onClick={() => setDevMode(!DEV_MODE)}>
          Mode dev : {DEV_MODE ? 'activé' : 'désactivé'}
          <span className="menu-button-detail">
            {DEV_MODE ? 'Énigmes à deux réussies, départ à l’ascenseur, pas de sauvegarde' : 'Pour tester les étages -1 et -2 (à activer chez les deux joueurs)'}
          </span>
        </button>
      )}
      <button type="button" className="menu-button" onClick={onBack}>
        Retour
      </button>
    </>
  )
}
