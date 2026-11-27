import { resolveAssetUrl } from '../loading/assetLoader'
import { worldOutput } from './masterVolume'
import { BufferPlayer, getAudioContext } from './bufferPlayer'
import { logSound, soundLogId } from './trailerAudioLog'

// Les sons sont créés au premier besoin plutôt qu'au chargement du fichier :
// à ce moment-là, l'écran de chargement a déjà récupéré leur fichier
// (resolveAssetUrl renvoie la copie en mémoire), alors qu'un `new Audio()`
// immédiat lancerait un deuxième téléchargement en parallèle.
// Chaque "lecteur" est un BufferPlayer (Web Audio, voir bufferPlayer.ts) qui
// se manipule comme un <audio>.
function lazyAudio(src: string, setup: (audio: BufferPlayer) => void) {
  let audio: BufferPlayer | null = null
  return () => {
    if (!audio) {
      audio = new BufferPlayer(src)
      setup(audio)
    }
    return audio
  }
}

const FOOTSTEP_SOURCES = ['/audio/footstep1.wav', '/audio/footstep2.wav', '/audio/footstep3.wav']

const footstepAudios = FOOTSTEP_SOURCES.map((src) =>
  lazyAudio(src, (audio) => {
    audio.volume = 0.1
  }),
)
let footstepIndex = 0

const landingAudio = lazyAudio('/audio/landing.mp3', (audio) => {
  audio.volume = 0.3
})

const doorOpenAudio = lazyAudio('/audio/door_open.wav', (audio) => {
  audio.volume = 0.4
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

function playOnce(getAudio: () => BufferPlayer, volume = 1) {
  const audio = getAudio()
  audio.volume = Math.min(1, Math.max(0, volume))
  audio.currentTime = 0
  audio.play().catch(() => {})
}

// Son en boucle qu'on démarre/arrête (respiration, battements de cœur...)
function loop(getAudio: () => BufferPlayer, playing: boolean, volume = 1) {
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

// Pas de l'entité du noir (niveau -2) : les sons de pas du joueur, joués
// plus lentement (plus graves, plus lourds) et bien plus fort, sur leurs
// propres lecteurs (pas de conflit avec les pas du joueur)
const entityStepAudios = FOOTSTEP_SOURCES.map((src) =>
  lazyAudio(src, (audio) => {
    audio.preservesPitch = false
    audio.playbackRate = 0.7
  }),
)
let entityStepIndex = 0
export function playEntityStep(volume: number) {
  if (volume <= 0.01) return
  playOnce(entityStepAudios[entityStepIndex], volume)
  entityStepIndex = (entityStepIndex + 1) % entityStepAudios.length
}

// Plusieurs causes possibles (néons du niveau 0, noir du niveau -2), chacune
// appelée à chaque image : le cœur bat tant qu'au moins une le demande
const heartbeatSources = new Set<string>()
export function setHeartbeat(playing: boolean, source = 'neon') {
  if (playing) heartbeatSources.add(source)
  else heartbeatSources.delete(source)
  loop(heartbeatAudio, heartbeatSources.size > 0, 1)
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
  playOnce(doorCloseAudio, 0.4)
}

// Porte lourde qui s'enfonce dans le sol (énigmes 2 et 3)
export function playHeavyDoorOpen() {
  playOnce(heavyDoorOpenAudio, 0.6)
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

// BOUCLE CONTINUE : lue par la Web Audio API (tampon décodé), sans le petit
// trou qu'un lecteur <audio> laisse à chaque tour de boucle d'un mp3. Les
// bords du fichier (silence ajouté par l'encodeur) sont sautés. Le fichier
// n'est décodé qu'à la première fois qu'on l'entend ; volume 0 = coupée.
// `pan` de -1 (gauche) à 1 (droite). Tout est lissé pour ne pas craquer.
const LOOP_EDGE = 0.06
function bufferLoop(src: string, rate = 1) {
  let nodes: { gain: GainNode; panner: StereoPannerNode } | null = null
  let loading = false
  // Journal du mode tournage : volume noté (la boucle « joue » au-dessus de 0)
  const logId = soundLogId(src)
  let logged = 0
  const log = (volume: number) => {
    const v = Math.min(1, Math.max(0, volume))
    if (v > 0.005 && logged <= 0.005) logSound({ type: 'play', id: logId, src, volume: v, loop: true, offset: LOOP_EDGE, rate })
    else if (v <= 0.005 && logged > 0.005) logSound({ type: 'pause', id: logId, src })
    else if (v > 0.005 && Math.abs(v - logged) > 0.01) logSound({ type: 'vol', id: logId, src, volume: v })
    else return
    logged = v
  }
  const start = () => {
    const context = getAudioContext()
    if (!context) return
    loading = true
    fetch(resolveAssetUrl(src))
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        const source = context.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.loopStart = LOOP_EDGE
        source.loopEnd = buffer.duration - LOOP_EDGE
        source.playbackRate.value = rate
        const gain = context.createGain()
        gain.gain.value = 0
        const panner = context.createStereoPanner()
        source.connect(gain).connect(panner).connect(worldOutput(context))
        source.start(0, LOOP_EDGE)
        nodes = { gain, panner }
      })
      .catch(() => {
        // Sans ce son
      })
  }
  return (volume: number, pan = 0) => {
    log(volume)
    if (!nodes) {
      if (volume > 0.005 && !loading) start()
      return
    }
    const now = nodes.gain.context.currentTime
    nodes.gain.gain.setTargetAtTime(Math.min(1, Math.max(0, volume)), now, 0.12)
    nodes.panner.pan.setTargetAtTime(Math.min(1, Math.max(-1, pan)), now, 0.12)
  }
}

// Salle A2 du niveau -1 (cuve, vannes et pompe). Boucles dont le volume
// suit la distance du joueur à la salle (0 = coupées, voir A2Logic)
const waterFillLoop = bufferLoop('/audio/water_flow.mp3')
const pumpMotorAudio = lazyAudio('/audio/pump_motor.mp3', (audio) => {
  audio.loop = true
})
const drainSuctionAudio = lazyAudio('/audio/drain_suction.mp3', () => {})
const valveSqueakAudio = lazyAudio('/audio/valve_squeak.mp3', () => {})

// Eau qui coule dans la cuve (vanne d'arrivée ouverte)
export function setWaterFill(volume: number) {
  waterFillLoop(0.5 * volume)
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
function playSegment(getAudio: () => BufferPlayer, start: number, duration: number, volume: number) {
  const audio = getAudio()
  const target = Math.min(1, Math.max(0, volume))
  audio.volume = target
  audio.currentTime = start
  audio.play().catch(() => {})
  const token = Symbol()
  ;(audio as BufferPlayer & { segmentToken?: symbol }).segmentToken = token
  const fade = Math.min(0.4, duration / 3)
  const begin = performance.now()
  const tick = () => {
    if ((audio as BufferPlayer & { segmentToken?: symbol }).segmentToken !== token) return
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

// Générateur de la salle A3 reparti : groupe électrogène en continu (boucle
// sans couture de 10 s)
const generatorHumAudio = lazyAudio('/audio/generator_hum.mp3', (audio) => {
  audio.loop = true
})

export function setGeneratorHum(volume: number) {
  loop(generatorHumAudio, volume > 0.01, 0.25 * volume)
}

// --- Salle B1 du niveau -1 (sol inondé, Entité 66 dans les conduits) --------

// Pas dans l'eau : extraits d'un même enregistrement (pas éclaboussants,
// repérés au décodage : chaque pas dure ~0,5 s). Un lecteur pour soi, un
// pour l'autre joueur, pour que leurs pas ne se coupent pas.
const WATER_STEP_SEGMENTS: [number, number][] = [
  [0.68, 0.5],
  [1.3, 0.45],
  [1.78, 0.5],
  [2.33, 0.5],
  [2.83, 0.5],
  [3.35, 0.45],
]
const waterStepAudios = [0, 1].map(() => lazyAudio('/audio/water_steps.mp3', () => {}))
let waterStepIndex = 0

// Tous les bruits d'un joueur dans l'eau (pas, brasses, plongeons) : baissés
// ensemble pour rester au niveau des autres sons (l'enregistrement est bien
// plus fort que celui des pas au sec). Ce que les créatures entendent ne
// change pas (voir noiseState).
const WATER_STEP_GAIN = 0.2
// `who` : 0 = soi, 1 = l'autre joueur
export function playWaterStep(volume: number, who: 0 | 1 = 0) {
  const [start, duration] = WATER_STEP_SEGMENTS[waterStepIndex]
  waterStepIndex = (waterStepIndex + 1 + Math.floor(Math.random() * 2)) % WATER_STEP_SEGMENTS.length
  playSegment(waterStepAudios[who], start, duration, WATER_STEP_GAIN * volume)
}

// Gouttes qui tombent dans l'eau : ambiance de la salle, volume selon la
// distance (0 = coupée)
const waterDripAudio = lazyAudio('/audio/water_drip.mp3', (audio) => {
  audio.loop = true
})

export function setWaterDrip(volume: number) {
  loop(waterDripAudio, volume > 0.01, volume)
}

// SONS PLACÉS À GAUCHE OU À DROITE : le lecteur passe par la Web Audio API
// (gain + panoramique stéréo). Le contexte audio n'est créé qu'au premier
// son, une fois que le joueur a cliqué pour entrer (sinon il serait bloqué).
type PannedSound = { audio: BufferPlayer }

function lazyPannedAudio(src: string, setup: (audio: BufferPlayer) => void) {
  let sound: PannedSound | null = null
  return () => {
    if (!sound) {
      const audio = new BufferPlayer(src, { panner: true })
      setup(audio)
      sound = { audio }
    }
    return sound
  }
}

// Boucle placée : `pan` de -1 (gauche) à 1 (droite)
function pannedLoop(getSound: () => PannedSound, volume: number, pan: number) {
  const sound = getSound()
  const playing = volume > 0.01
  const level = Math.min(1, Math.max(0, volume))
  sound.audio.volume = level
  if (sound.audio.panner) sound.audio.panner.pan.value = Math.min(1, Math.max(-1, pan))
  if (playing && sound.audio.paused) sound.audio.play().catch(() => {})
  else if (!playing && !sound.audio.paused) sound.audio.pause()
}

// L'Entité 66 rampe dans le conduit
const ventCrawlAudio = lazyPannedAudio('/audio/vent_crawl.mp3', (audio) => {
  audio.loop = true
})
export function setVentCrawl(volume: number, pan: number) {
  pannedLoop(ventCrawlAudio, 0.8 * volume, pan)
}

// Elle secoue une grille
const ventRattleAudio = lazyPannedAudio('/audio/vent_rattle.mp3', (audio) => {
  audio.loop = true
})
export function setVentRattle(volume: number, pan: number) {
  pannedLoop(ventRattleAudio, volume, pan)
}

// Elle se montre derrière la grille : sa respiration (même enregistrement
// que celle du monstre, sur un lecteur à part)
const entityBreathAudio = lazyPannedAudio('/audio/monster_breathing.wav', (audio) => {
  audio.loop = true
  audio.playbackRate = 0.8
})
export function setEntityBreath(volume: number, pan: number) {
  pannedLoop(entityBreathAudio, volume, pan)
}

// --- Salle B2 du niveau -1 (vannes, écluses, Entité 66 mortelle) ------------
// Extraits repérés au décodage dans les fichiers d'origine (voir CREDITS.md)
const entityScreamAudio = lazyAudio('/audio/entity_scream.mp3', () => {})
const grilleHitAudio = lazyAudio('/audio/grille_hit.mp3', () => {})
const grilleSplashAudio = lazyAudio('/audio/grille_splash.mp3', () => {})

// L'Entité 66 sort du conduit et se jette sur un joueur
export function playEntityScream(volume: number) {
  playSegment(entityScreamAudio, 0, 2.6, volume)
}

// La grille du conduit arrachée tombe dans l'eau
export function playGrilleFall(volume: number) {
  playSegment(grilleHitAudio, 0, 1.1, 0.9 * volume)
  playSegment(grilleSplashAudio, 1.2, 0.9, 0.8 * volume)
}

// Coup de bélier : une vanne ouverte fait cogner les tuyaux (très fort,
// c'est ce qui attire l'Entité). Deux lecteurs, pour deux vannes de suite.
const valveClangAudios = [0, 1].map(() => lazyAudio('/audio/valve_clang.mp3', () => {}))
let valveClangIndex = 0
export function playValveClang(volume: number) {
  playSegment(valveClangAudios[valveClangIndex], 0, 1.1, volume)
  valveClangIndex = (valveClangIndex + 1) % valveClangAudios.length
}

// Porte-écluse qui pivote (levier tenu ou relâché)
const sluiceGateAudio = lazyAudio('/audio/sluice_gate.mp3', () => {})
export function playSluiceGate(volume: number) {
  playSegment(sluiceGateAudio, 7.2, 1.3, 0.7 * volume)
}

// Le courant pousse l'eau dans une portion du canal (jet d'arrivée) :
// même enregistrement que le remplissage de A2, sur un lecteur à part
const canalFlowLoop = bufferLoop('/audio/water_flow.mp3')
export function setCanalFlow(volume: number) {
  canalFlowLoop(0.6 * volume)
}

// Le flotteur aspiré par la grille d'un cul-de-sac
const floatSuctionAudio = lazyAudio('/audio/drain_suction.mp3', () => {})
export function playFloatSuction(volume: number) {
  playSegment(floatSuctionAudio, 0, 1.6, 0.6 * volume)
}

// --- Salle B3 du niveau -1 (puits de lumière, miroirs) ---------------------
// Miroir qui pivote d'un cran (grincement). Deux lecteurs : deux miroirs
// peuvent tourner coup sur coup.
const mirrorRotateAudios = [0, 1].map(() => lazyAudio('/audio/mirror_rotate.mp3', () => {}))
let mirrorRotateIndex = 0
export function playMirrorRotate(volume: number) {
  playOnce(mirrorRotateAudios[mirrorRotateIndex], 0.8 * volume)
  mirrorRotateIndex = (mirrorRotateIndex + 1) % mirrorRotateAudios.length
}

// --- Ombre aquatique (aile A du niveau -1) ----------------------------------
// Sons CC0 Freesound (voir CREDITS.md), extraits repérés au décodage

// Grondement sourd sous l'eau, tant qu'elle est sortie de son repaire
const shadowRumbleAudio = lazyPannedAudio('/audio/shadow_rumble.mp3', (audio) => {
  audio.loop = true
})
export function setShadowRumble(volume: number, pan: number) {
  pannedLoop(shadowRumbleAudio, volume, pan)
}

const shadowCreatureAudio = lazyAudio('/audio/shadow_creature.mp3', () => {})
const shadowGrowlAudio = lazyAudio('/audio/shadow_growl.mp3', () => {})
const shadowGrabSplashAudio = lazyAudio('/audio/shadow_grab_splash.mp3', () => {})
const underwaterStruggleAudio = lazyAudio('/audio/underwater_struggle.mp3', () => {})
const screenCrackAudio = lazyAudio('/audio/screen_crack.mp3', () => {})

// Elle se réveille et sort de son repaire
export function playShadowWake(volume: number) {
  playSegment(shadowCreatureAudio, 2.25, 4, volume)
}

// Elle se jette sur un nageur et l'entraîne au fond : grognement et grosse
// éclaboussure (entendus aussi par l'autre joueur, selon la distance)
export function playShadowGrab(volume: number) {
  playSegment(shadowGrowlAudio, 6.75, 3, 0.8 * volume)
  playSegment(shadowGrabSplashAudio, 0, 4, volume)
}

// Le joueur tué, sous l'eau : il se débat, puis l'écran se fend
export function playUnderwaterStruggle() {
  playSegment(underwaterStruggleAudio, 0, 3, 1)
}
export function playScreenCrack() {
  playSegment(screenCrackAudio, 0, 0.65, 1)
}

// --- Salle F du niveau -1 (la Grande Bonde) ----------------------------------
// Mêmes enregistrements que la salle A2, sur des lecteurs à part

// Pompe principale qui vide le bassin
const fPumpMotorAudio = lazyAudio('/audio/pump_motor.mp3', (audio) => {
  audio.loop = true
  audio.playbackRate = 0.8
})
export function setFPumpMotor(volume: number) {
  loop(fPumpMotorAudio, volume > 0.01, 0.75 * volume)
}

// Hélice du tunnel qui brasse l'eau
const fPropellerLoop = bufferLoop('/audio/water_flow.mp3', 0.6)
export function setFPropellerChurn(volume: number) {
  fPropellerLoop(0.2 * volume)
}

// Un joueur happé par l'hélice : grosse éclaboussure (début de
// l'enregistrement de la prise de l'Ombre, sans son grognement)
const waterGrabAudio = lazyAudio('/audio/shadow_grab_splash.mp3', () => {})
export function playWaterGrab(volume: number) {
  playSegment(waterGrabAudio, 0, 4, volume)
}

// --- Labyrinthe du -2 : fuites de vapeur -------------------------------------
const steamHissLoop = bufferLoop('/audio/steam_hiss.mp3')
export function setSteamHiss(volume: number, pan: number) {
  steamHissLoop(volume, pan)
}

// --- Labyrinthe du -2 : le nounours piégé ------------------------------------
// Rire de dément (type Joker) quand il se jette sur le joueur
const teddyLaughAudio = lazyAudio('/audio/teddy_laugh.mp3', (audio) => {
  audio.volume = 1
})
export function playTeddyLaugh() {
  const audio = teddyLaughAudio()
  audio.currentTime = 0
  audio.play().catch(() => {})
}

// --- Niveau -2 : lampe torche et piles -------------------------
const flashlightClickAudio = lazyAudio('/audio/flashlight_click.mp3', () => {})
const batteryInsertAudio = lazyAudio('/audio/battery_insert.mp3', () => {})

// Interrupteur de la lampe (allumage, extinction, batterie à plat)
export function playFlashlightClick() {
  playOnce(flashlightClickAudio, 0.5)
}

// Piles prises dans un carton ou glissées dans la lampe
export function playBatteryInsert(volume = 1) {
  playOnce(batteryInsertAudio, 0.8 * volume)
}

// --- Fin du jeu (cinématique et dossier) -------------------------------------
// Sons de l'interface : ils sortent hors du canal du monde, qui est coupé
// au moment du noir (voir masterVolume, setWorldSilenced)
function lazyUiAudio(src: string) {
  let audio: BufferPlayer | null = null
  return () => (audio ??= new BufferPlayer(src, { ui: true }))
}
const boardPinAudio = lazyUiAudio('/audio/board_pin.mp3')
const neonHumAudio = lazyUiAudio('/audio/neon_hum.mp3')
const stampThudAudio = lazyUiAudio('/audio/stamp_thud.mp3')
const radioStaticAudio = lazyUiAudio('/audio/radio_static.mp3')

// Dernière photo punaisée sur le tableau (aussi les lignes du dossier, plus bas)
export function playBoardPin(volume = 1) {
  playOnce(boardPinAudio, volume)
}

// Bourdonnement de néon qui monte pendant `duration` secondes, jusqu'à la
// coupure nette (stopEndingHum)
let humToken = 0
export function startEndingHum(duration: number) {
  const audio = neonHumAudio()
  const token = ++humToken
  audio.volume = 0
  audio.currentTime = 0
  audio.play().catch(() => {})
  const begin = performance.now()
  const tick = () => {
    if (token !== humToken) return
    const t = Math.min(1, (performance.now() - begin) / 1000 / duration)
    audio.volume = 0.04 + 0.96 * t * t // lent au début, puis de plus en plus fort
    if (t < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
export function stopEndingHum() {
  humToken++
  neonHumAudio().pause()
}

export function playStampThud() {
  playOnce(stampThudAudio, 1)
}

// Grésillement de la transmission radio. duration : secondes avant la coupure
export function playRadioStatic(volume: number, duration: number) {
  playSegment(radioStaticAudio, 0, duration, volume)
}
