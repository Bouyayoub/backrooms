import { updateSettings, useSettings } from '../settings/settings'
import { HAS_MOUSE } from '../input/pointerLock'

// OPTIONS : volume général, vitesse du regard, ATH tactile (PC seulement)
// et les touches (depuis l'accueil ; le menu pause y va directement)
export function SettingsPanel({ onBack, onControls }: { onBack: () => void; onControls?: () => void }) {
  const { volume, sensitivity, touchHud } = useSettings()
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
      {HAS_MOUSE && (
        <button type="button" className="menu-button" onClick={() => updateSettings({ touchHud: !touchHud })}>
          {touchHud ? "Désactiver l'ATH tactile" : "Activer l'ATH tactile"}
        </button>
      )}
      {onControls && (
        <button type="button" className="menu-button" onClick={onControls}>
          Commandes
        </button>
      )}
      <button type="button" className="menu-button" onClick={onBack}>
        Retour
      </button>
    </>
  )
}
