import { getSettings, subscribeSettings } from '../settings/settings'

// VOLUME GÉNÉRAL. Partout dans le jeu, les sons règlent leur propre volume
// (audio.volume = ...) sans s'occuper du volume général : chaque lecteur
// créé par soundManager passe par applyMasterVolume, qui multiplie tout ce
// qu'on lui donne. Les boucles Web Audio passent par un gain général.

const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume')!
const players = new Set<() => void>()
let masterGain: GainNode | null = null
// Coupure provisoire : le temps de remettre une sauvegarde en place, sinon
// tous les sons des énigmes déjà résolues se joueraient d'un coup
let muted = false

function master() {
  return muted ? 0 : getSettings().volume
}

export function applyMasterVolume(audio: HTMLAudioElement) {
  let own = 1
  const refresh = () => native.set!.call(audio, own * master())
  Object.defineProperty(audio, 'volume', {
    get: () => own,
    set: (value: number) => {
      own = Math.min(1, Math.max(0, value))
      refresh()
    },
  })
  refresh()
  players.add(refresh)
}

// Sortie des sons Web Audio qui ne passent pas par un lecteur <audio>
export function masterOutput(context: AudioContext) {
  if (!masterGain) {
    masterGain = context.createGain()
    masterGain.gain.value = master()
    masterGain.connect(context.destination)
  }
  return masterGain
}

function refreshAll() {
  players.forEach((refresh) => refresh())
  if (masterGain) masterGain.gain.value = master()
}
subscribeSettings(refreshAll)

export function setSoundMuted(value: boolean) {
  muted = value
  refreshAll()
}
