// État d'une dalle lumineuse : allumée fixe, allumée qui clignote, éteinte.
export type LightPanelState = 'on-steady' | 'on-flicker' | 'off'

// Avec le nouveau plafond texturé (voir CeilingGrid), l'espacement des
// cadres lumineux est fixe (LIGHT_EVERY_N_IMAGES) : un preset ne décide donc
// plus quelles cases ont une lumière, juste l'état (allumé/clignotant/éteint)
// de chacune, par position dans la séquence.
export type CeilingLightingPreset = {
  name: string
  getState: (lightIndex: number, totalLights: number) => LightPanelState
}

// Couloir "classique" : les dalles lumineuses clignotent, et une sur cinq
// est totalement éteinte, créant une zone sombre (le brouillard laisse
// deviner la suite du couloir au-delà).
export const SPARSE_WITH_OUTAGES: CeilingLightingPreset = {
  name: 'sparse-with-outages',
  getState: (i) => (i % 5 === 4 ? 'off' : 'on-flicker'),
}

// Couloir très éclairé : toutes les dalles fonctionnent normalement, sauf
// une seule qui clignote. L'ambiance repose sur ce contraste.
export const FULLY_LIT_SINGLE_FLICKER: CeilingLightingPreset = {
  name: 'fully-lit-single-flicker',
  getState: (i, total) => (i === Math.floor(total / 2) ? 'on-flicker' : 'on-steady'),
}
