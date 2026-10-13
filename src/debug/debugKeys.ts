import { useEffect } from 'react'

// Raccourcis clavier de debug, dev uniquement : un par énigme, sur les
// touches chiffres (Digit1 = énigme 1, Digit2 = énigme 2...). On teste
// event.code (position physique) et pas event.key : Digit1 est la touche
// "&" en AZERTY et "1" en QWERTY, le raccourci reste au même endroit.
//
// Chaque énigme déclare son raccourci depuis son propre fichier avec
// registerDebugKey ; la liste complète s'affiche dans la console (F12) au
// lancement.
type DebugKey = { description: string; action: () => void }

const debugKeys = new Map<string, DebugKey>()

export function registerDebugKey(code: string, description: string, action: () => void) {
  if (!import.meta.env.DEV) return
  debugKeys.set(code, { description, action })
}

export function useDebugKeys() {
  useEffect(() => {
    if (!import.meta.env.DEV) return

    console.table(
      Object.fromEntries([...debugKeys].map(([code, key]) => [code, key.description])),
    )

    const onKeyDown = (e: KeyboardEvent) => {
      // Pas de déclenchement en tapant dans un champ (code du téléphone...)
      // ni en répétition quand la touche reste enfoncée.
      if (e.repeat || e.target instanceof HTMLInputElement) return
      debugKeys.get(e.code)?.action()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
