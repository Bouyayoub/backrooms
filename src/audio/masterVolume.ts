import { getSettings, subscribeSettings } from '../settings/settings'

// VOLUME GÉNÉRAL. Partout dans le jeu, les sons règlent leur propre volume
// (audio.volume = ...) sans s'occuper du volume général : tous les sons
// (Web Audio, voir bufferPlayer.ts) sortent par un même gain général.

let masterGain: GainNode | null = null
// Coupure provisoire : le temps de remettre une sauvegarde en place, sinon
// tous les sons des énigmes déjà résolues se joueraient d'un coup
let muted = false

function master() {
  return muted ? 0 : getSettings().volume
}

// Sortie commune de tous les sons
export function masterOutput(context: AudioContext) {
  if (!masterGain) {
    masterGain = context.createGain()
    masterGain.gain.value = master()
    masterGain.connect(context.destination)
  }
  return masterGain
}

function refreshAll() {
  if (masterGain) masterGain.gain.value = master()
}
subscribeSettings(refreshAll)

export function setSoundMuted(value: boolean) {
  muted = value
  refreshAll()
}
