import type { LightPanelState } from './CeilingLightPanel'

export type CeilingLightingPreset = {
  name: string
  lightEveryRows: number
  lightEveryCols: number
  getState: (lightIndex: number, totalLights: number) => LightPanelState
}

const LIGHT_EVERY_ROWS = 4
const LIGHT_EVERY_COLS = 4

// Couloir "classique" : les dalles lumineuses clignotent, et une sur cinq
// est totalement éteinte, créant une zone sombre (le brouillard laisse
// deviner la suite du couloir au-delà).
export const SPARSE_WITH_OUTAGES: CeilingLightingPreset = {
  name: 'sparse-with-outages',
  lightEveryRows: LIGHT_EVERY_ROWS,
  lightEveryCols: LIGHT_EVERY_COLS,
  getState: (i) => (i % 5 === 4 ? 'off' : 'on-flicker'),
}

// Couloir très éclairé : toutes les dalles fonctionnent normalement, sauf
// une seule qui clignote. L'ambiance repose sur ce contraste.
export const FULLY_LIT_SINGLE_FLICKER: CeilingLightingPreset = {
  name: 'fully-lit-single-flicker',
  lightEveryRows: LIGHT_EVERY_ROWS,
  lightEveryCols: LIGHT_EVERY_COLS,
  getState: (i, total) => (i === Math.floor(total / 2) ? 'on-flicker' : 'on-steady'),
}
