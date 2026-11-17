import { resolveAssetUrl } from '../loading/assetLoader'

// Les sons sont créés au premier besoin plutôt qu'au chargement du fichier :
// à ce moment-là, l'écran de chargement a déjà récupéré leur fichier
// (resolveAssetUrl renvoie la copie en mémoire), alors qu'un `new Audio()`
// immédiat lancerait un deuxième téléchargement en parallèle.
function lazyAudio(src: string, setup: (audio: HTMLAudioElement) => void) {
  let audio: HTMLAudioElement | null = null
  return () => {
    if (!audio) {
      audio = new Audio(resolveAssetUrl(src))
      setup(audio)
    }
    return audio
  }
}

const FOOTSTEP_SOURCES = ['/audio/footstep1.wav', '/audio/footstep2.wav', '/audio/footstep3.wav']

const footstepAudios = FOOTSTEP_SOURCES.map((src) =>
  lazyAudio(src, (audio) => {
    audio.volume = 0.05
  }),
)
let footstepIndex = 0

const landingAudio = lazyAudio('/audio/landing.mp3', (audio) => {
  audio.volume = 0.3
})

const doorOpenAudio = lazyAudio('/audio/door_open.wav', (audio) => {
  audio.volume = 0.6
})

const cameraShutterAudio = lazyAudio('/audio/camera_shutter.wav', (audio) => {
  audio.volume = 0.6
})

const ambientAudio = lazyAudio('/audio/light-crackle.wav', (audio) => {
  audio.loop = true
  audio.volume = 0.95
})
let ambientStarted = false

// Alterne les 3 sons de pas les uns après les autres (pas aléatoire), pour
// une cadence de marche cohérente plutôt qu'une répétition identique.
export function playFootstep() {
  const audio = footstepAudios[footstepIndex]()
  footstepIndex = (footstepIndex + 1) % footstepAudios.length
  audio.currentTime = 0
  audio.play().catch(() => {})
}

export function playLanding() {
  const audio = landingAudio()
  audio.currentTime = 0
  audio.play().catch(() => {})
}

export function playDoorOpen() {
  const audio = doorOpenAudio()
  audio.currentTime = 0
  audio.play().catch(() => {})
}

export function playCameraShutter() {
  const audio = cameraShutterAudio()
  audio.currentTime = 0
  audio.play().catch(() => {})
}

// Les navigateurs bloquent la lecture audio tant qu'aucun geste utilisateur
// n'a eu lieu sur la page. On retente si le premier appel a été refusé.
export function ensureAmbientStarted() {
  if (ambientStarted) return
  ambientStarted = true
  ambientAudio().play().catch(() => {
    ambientStarted = false
  })
}

// --- Boutons, néons (énigme 8) et mort --------------------------------------
// L'ambiance des néons reste celle de light-crackle (pas de sons dédiés).

function playOnce(getAudio: () => HTMLAudioElement, volume = 1) {
  const audio = getAudio()
  audio.volume = Math.min(1, Math.max(0, volume))
  audio.currentTime = 0
  audio.play().catch(() => {})
}

// Son en boucle qu'on démarre/arrête (respiration, battements de cœur...)
function loop(getAudio: () => HTMLAudioElement, playing: boolean, volume = 1) {
  const audio = getAudio()
  audio.volume = Math.min(1, Math.max(0, volume))
  if (playing && audio.paused) audio.play().catch(() => {})
  else if (!playing && !audio.paused) audio.pause()
}

const buttonClickAudio = lazyAudio('/audio/button_click.mp3', () => {})
const heartbeatAudio = lazyAudio('/audio/heartbeat.wav', (audio) => {
  audio.loop = true
})
const monsterBreathingAudio = lazyAudio('/audio/monster_breathing.wav', (audio) => {
  audio.loop = true
})
const monsterScreamAudio = lazyAudio('/audio/monster_scream.wav', () => {})
const deathImpactAudio = lazyAudio('/audio/death_impact.wav', () => {})

// À l'appui seulement (pas au relâchement)
export function playButtonClick() {
  playOnce(buttonClickAudio, 0.6)
}

export function setHeartbeat(playing: boolean) {
  loop(heartbeatAudio, playing, 1)
}

export function setMonsterBreathing(playing: boolean) {
  loop(monsterBreathingAudio, playing, 1)
}

export function playMonsterScream() {
  playOnce(monsterScreamAudio, 0.1)
}

export function playDeathImpact() {
  playOnce(deathImpactAudio, 0.8)
}

// Sirène de l'énigme 7 (mauvaise réponse)
const alarmAudio = lazyAudio('/audio/alarm.wav', (audio) => {
  audio.loop = true
})

export function setAlarm(playing: boolean) {
  loop(alarmAudio, playing, 0.7)
}

// Ascenseur (énigme 10)
const keypadBeepAudio = lazyAudio('/audio/keypad_beep.wav', () => {})
const keypadErrorAudio = lazyAudio('/audio/keypad_error.mp3', () => {})
const elevatorDingAudio = lazyAudio('/audio/elevator_ding.wav', () => {})
const elevatorDoorsAudio = lazyAudio('/audio/elevator_doors.wav', () => {})

// Chaque touche du clavier de l'ascenseur
export function playKeypadBeep() {
  playOnce(keypadBeepAudio, 0.5)
}

// Mauvais code
export function playKeypadError() {
  playOnce(keypadErrorAudio, 0.6)
}

// Bon code : l'ascenseur arrive
export function playElevatorDing() {
  playOnce(elevatorDingAudio, 0.7)
}

// Les portes coulissent
export function playElevatorDoors() {
  playOnce(elevatorDoorsAudio, 0.6)
}

// Moteur de la cabine pendant le trajet (boucle)
const elevatorRideAudio = lazyAudio('/audio/elevator_ride.wav', (audio) => {
  audio.loop = true
})

export function setElevatorRide(playing: boolean) {
  loop(elevatorRideAudio, playing, 0.6)
}

// Portes et mécanismes des énigmes 1 à 3, écrans de code des énigmes 5a/5b
const doorCloseAudio = lazyAudio('/audio/door_close.mp3', () => {})
const heavyDoorOpenAudio = lazyAudio('/audio/heavy_door_open.mp3', () => {})
const grateAudio = lazyAudio('/audio/grate.mp3', () => {})
const leverAudio = lazyAudio('/audio/lever.mp3', () => {})
const puzzleSolvedAudio = lazyAudio('/audio/puzzle_solved.mp3', () => {})

// Porte du sas (énigme 1) qui se referme d'un coup
export function playDoorClose() {
  playOnce(doorCloseAudio, 0.6)
}

// Porte lourde qui s'enfonce dans le sol (énigmes 2 et 3)
export function playHeavyDoorOpen() {
  playOnce(heavyDoorOpenAudio, 0.7)
}

// Grille du conduit qui se lève ou commence à redescendre (énigme 3)
export function playGrate() {
  playOnce(grateAudio, 0.6)
}

// Levier abaissé (énigme 3)
export function playLever() {
  playOnce(leverAudio, 0.7)
}

// Casse-tête résolu : le courant revient, l'écran du code s'allume
export function playPuzzleSolved() {
  playOnce(puzzleSolvedAudio, 0.6)
}

// Salle A2 du niveau -1 (cuve, vannes et pompe). Boucles dont le volume
// suit la distance du joueur à la salle (0 = coupées, voir A2Logic)
const waterFillAudio = lazyAudio('/audio/water_fill.mp3', (audio) => {
  audio.loop = true
})
const pumpMotorAudio = lazyAudio('/audio/pump_motor.mp3', (audio) => {
  audio.loop = true
})
const drainSuctionAudio = lazyAudio('/audio/drain_suction.mp3', () => {})
const valveSqueakAudio = lazyAudio('/audio/valve_squeak.mp3', () => {})

// Eau qui coule dans la cuve (vanne d'arrivée ouverte)
export function setWaterFill(volume: number) {
  loop(waterFillAudio, volume > 0.01, 0.5 * volume)
}

// Moteur de la pompe de vidange
export function setPumpMotor(volume: number) {
  loop(pumpMotorAudio, volume > 0.01, 0.6 * volume)
}

// La bouche de filtration aspire : la cuve se vide d'un coup
export function playDrainSuction(volume: number) {
  playOnce(drainSuctionAudio, 0.8 * volume)
}

// Volant de la vanne du fond de la cuve
export function playValveSqueak(volume = 1) {
  playOnce(valveSqueakAudio, 0.7 * volume)
}

// Joue seulement un extrait d'un son plus long (`start`, `duration` en
// secondes), avec un court fondu à la fin
function playSegment(getAudio: () => HTMLAudioElement, start: number, duration: number, volume: number) {
  const audio = getAudio()
  const target = Math.min(1, Math.max(0, volume))
  audio.volume = target
  audio.currentTime = start
  audio.play().catch(() => {})
  const token = Symbol()
  ;(audio as HTMLAudioElement & { segmentToken?: symbol }).segmentToken = token
  const fade = Math.min(0.4, duration / 3)
  const begin = performance.now()
  const tick = () => {
    if ((audio as HTMLAudioElement & { segmentToken?: symbol }).segmentToken !== token) return
    const elapsed = (performance.now() - begin) / 1000
    if (elapsed >= duration) {
      audio.pause()
      return
    }
    audio.volume = target * Math.min(1, (duration - elapsed) / fade)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

// Salle A3 du niveau -1 (tuyaux et circuit). Extraits repérés dans les
// fichiers d'origine (plus longs, voir CREDITS.md)
const flapLatchAudio = lazyAudio('/audio/flap_latch.mp3', () => {})
const circuitBuzzAudio = lazyAudio('/audio/circuit_buzz.mp3', () => {})
const systemStartAudio = lazyAudio('/audio/system_start.mp3', () => {})

// Un joueur heurte le clapet à la sortie de son tuyau
export function playFlapLatch(volume: number) {
  playSegment(flapLatchAudio, 7.65, 0.6, 0.9 * volume)
}

// Clapet retombé seul : le circuit n'a pas été fermé
export function playCircuitBuzz(volume: number) {
  playSegment(circuitBuzzAudio, 0, 0.9, 0.5 * volume)
}

// Circuit fermé : la pompe principale redémarre
export function playSystemStart(volume: number) {
  playSegment(systemStartAudio, 9.6, 7, 0.8 * volume)
}

// Générateur de la salle A3 reparti : moteur en continu (même enregistrement
// que la pompe de A2, sur un lecteur à part)
const generatorHumAudio = lazyAudio('/audio/pump_motor.mp3', (audio) => {
  audio.loop = true
  audio.playbackRate = 0.85
})

export function setGeneratorHum(volume: number) {
  loop(generatorHumAudio, volume > 0.01, 0.45 * volume)
}
