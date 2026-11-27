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

// Sons du MONDE (pas, créatures, machines, ambiance) : ils passent par un
// gain à part, coupé pendant l'écran de fin. Les sons de l'écran de fin
// eux-mêmes sortent directement par masterOutput.
let worldGain: GainNode | null = null
let worldSilenced = false

export function worldOutput(context: AudioContext) {
  if (!worldGain) {
    worldGain = context.createGain()
    worldGain.gain.value = worldSilenced ? 0 : 1
    worldGain.connect(masterOutput(context))
  }
  return worldGain
}

// fade : durée (s) du retour ou de la coupure ; 0 = coupure nette
export function setWorldSilenced(value: boolean, fade = 0) {
  worldSilenced = value
  if (!worldGain) return
  const gain = worldGain.gain
  const now = worldGain.context.currentTime
  gain.cancelScheduledValues(now)
  if (fade <= 0) gain.setValueAtTime(value ? 0 : 1, now)
  else {
    gain.setValueAtTime(gain.value, now)
    gain.linearRampToValueAtTime(value ? 0 : 1, now + fade)
  }
}

function refreshAll() {
  if (masterGain) masterGain.gain.value = master()
}
subscribeSettings(refreshAll)

export function setSoundMuted(value: boolean) {
  muted = value
  refreshAll()
}
