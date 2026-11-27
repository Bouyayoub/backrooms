import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import type * as THREE from 'three'
import { playerPosition, setEyeHeight, setPlayerGrounded } from '../player/playerState'
import { setRemoteState } from '../network/remotePlayerState'
import { getLoadingSnapshot, setLoadingPhase } from '../loading/loadingState'
import { ensureAmbientStarted, playFootstep, playWaterStep } from '../audio/soundManager'
import { waterSurfaceAt } from '../scene/water'
import { SWIM_EYE_HEIGHT } from '../player/locomotionConfig'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { TrailerActor, TrailerMonster, type MonsterPoseRef, type PoseRef, type ActorPose } from './TrailerActors'
import { setTrailerLoading, setTrailerOverlay } from './TrailerOverlay'
import { CAPTIONS, SHOTS, TRAILER_DURATION, type Cue, type Shot } from './shots'
import { localBeam, localBeamAim, remoteBeam } from '../flashlight/chestFlashlight'
import { beamPower } from '../flashlight/flashlightState'

// Le "réalisateur" du trailer, à la place de PlayerController (voir
// trailerMode.ts). À chaque image : trouve le shot en cours, déclenche ses
// événements, place la caméra et les acteurs, publie A comme position du
// joueur et B comme joueur distant, met à jour la surimpression.
//
// Le temps vient de performance.now() : tools/trailer/capture-trailer.mjs le remplace par
// une horloge virtuelle qui avance d'exactement 1/30 s entre deux captures,
// d'où une vidéo fluide même si le rendu d'une image prend plus longtemps.
// Le trailer démarre quand le script met window.__trailerGo à true.

const FLOOR_Y = -ROOM_HEIGHT / 2
const STANDING_EYE = 1.6
const CROUCH_EYE = 0.9
const FAR_AWAY = 9999
const CAPTION_FADE = 0.4
const CARD_FADE = 0.6
const FLASH_DURATION = 0.15
// Distance entre deux bruits de pas, selon l'allure
const STEP_LENGTH: Partial<Record<ActorPose['anim'], number>> = { run: 1.6, walk: 1.1, crouchwalk: 1.0 }
const FOOTSTEP_HEARING = 9

type TrailerWindow = Window & {
  __trailerGo?: boolean
  __trailerReady?: boolean
  __trailerT0?: number
  __trailerDuration?: number
  __trailerShots?: { name: string; start: number }[]
}
const w = window as TrailerWindow
w.__trailerDuration = TRAILER_DURATION
// Début de chaque shot, pour caler la musique au montage
w.__trailerShots = SHOTS.map((shot, i) => ({
  name: shot.name,
  start: SHOTS.slice(0, i).reduce((total, previous) => total + previous.duration, 0),
}))

function fade(t: number, from: number, to: number, length: number) {
  if (t < from || t > to) return 0
  return Math.min(1, (t - from) / length, (to - t) / length)
}

function eyeOf(pose: ActorPose) {
  if (pose.anim === 'swim' || pose.anim === 'treadwater') return SWIM_EYE_HEIGHT
  if (pose.anim === 'sitdodge') return 0.85
  return pose.anim === 'crouch' || pose.anim === 'crouchwalk' ? CROUCH_EYE : STANDING_EYE
}

type StepTracker = { x: number; z: number; distance: number }

function trackFootsteps(pose: ActorPose | null, tracker: StepTracker, camera: THREE.Camera) {
  if (!pose) return
  const moved = Math.hypot(pose.x - tracker.x, pose.z - tracker.z)
  tracker.x = pose.x
  tracker.z = pose.z
  const stepLength = STEP_LENGTH[pose.anim]
  // Un saut de plus d'un mètre d'une image à l'autre = changement de shot
  if (!stepLength || moved > 1) return
  tracker.distance += moved
  if (tracker.distance < stepLength) return
  tracker.distance -= stepLength
  const distance = Math.hypot(pose.x - camera.position.x, pose.z - camera.position.z)
  if (distance >= FOOTSTEP_HEARING) return
  // Dans l'eau peu profonde : pas dans l'eau (on patauge)
  const surface = waterSurfaceAt(pose.x, pose.z)
  if (surface !== null && surface > (pose.y ?? FLOOR_Y) + 0.05) playWaterStep(Math.max(0.15, 1 - distance / FOOTSTEP_HEARING))
  else playFootstep()
}

export function TrailerRig() {
  const cameraRef = useRef<THREE.PerspectiveCamera>(null)
  const poseA = useRef<ActorPose | null>(null) as PoseRef
  const poseB = useRef<ActorPose | null>(null) as PoseRef
  const monsterPose = useRef(null) as MonsterPoseRef
  const t0 = useRef<number | null>(null)
  const shotIndex = useRef(-1)
  const pendingCues = useRef<Cue[]>([])
  const stepsA = useRef<StepTracker>({ x: 0, z: 0, distance: 0 })
  const stepsB = useRef<StepTracker>({ x: 0, z: 0, distance: 0 })

  // Priorité -1 : passe avant les composants du jeu, qui lisent dans la
  // même image la position du joueur publiée ici
  useFrame(() => {
    const camera = cameraRef.current
    if (!camera) return

    // Entrée automatique dans la partie dès que la scène est prête
    if (getLoadingSnapshot().phase === 'ready') {
      setLoadingPhase('entered')
      ensureAmbientStarted()
      w.__trailerReady = true
    }

    const now = performance.now() / 1000
    if (t0.current === null && w.__trailerGo) {
      t0.current = now
      w.__trailerT0 = now * 1000
    }
    const time = t0.current === null ? 0 : Math.min(now - t0.current, TRAILER_DURATION - 0.001)

    // Shot en cours et temps local
    let index = 0
    let start = 0
    while (index < SHOTS.length - 1 && time >= start + SHOTS[index].duration) {
      start += SHOTS[index].duration
      index++
    }
    const shot: Shot = SHOTS[index]
    const t = time - start

    if (t0.current !== null && index !== shotIndex.current) {
      shotIndex.current = index
      const dynamicCues = shot.enter?.() ?? []
      pendingCues.current = [...(shot.cues ?? []), ...dynamicCues].sort((a, b) => a.at - b.at)
    }
    while (pendingCues.current.length > 0 && pendingCues.current[0].at <= t) {
      pendingCues.current.shift()!.run()
    }
    if (t0.current !== null) shot.frame?.(t)

    // Acteurs
    const a = t0.current === null ? null : (shot.a?.(t) ?? null)
    const b = t0.current === null ? null : (shot.b?.(t) ?? null)
    poseA.current = a
    poseB.current = b
    monsterPose.current = t0.current === null ? null : (shot.monster?.(t) ?? null)

    // Caméra
    const pose = shot.camera(t)

    // A = "le joueur" pour les mécaniques du jeu (plaques, néons, sons...).
    // Sans A, c'est la caméra : les vraies lumières sont attribuées autour
    // du joueur
    const eyeA = a ? eyeOf(a) : STANDING_EYE
    if (a) playerPosition.set(a.x, (a.y ?? FLOOR_Y) + eyeA, a.z)
    else if (t0.current !== null) playerPosition.set(pose.pos[0], pose.pos[1], pose.pos[2])
    else playerPosition.set(FAR_AWAY, FLOOR_Y + eyeA, FAR_AWAY)
    setEyeHeight(eyeA)
    setPlayerGrounded(true)
    // Lampe de A vu de l'extérieur : dans l'axe de son corps
    localBeamAim.active = Boolean(a?.lamp)
    if (a?.lamp) {
      const pitch = a.beamPitch ?? -0.08
      localBeamAim.dir.set(-Math.sin(a.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(a.yaw) * Math.cos(pitch))
    }
    // B = le coéquipier connecté
    const eyeB = b ? eyeOf(b) : STANDING_EYE
    setRemoteState({
      x: b?.x ?? FAR_AWAY,
      y: (b?.y ?? FLOOR_Y) + eyeB,
      z: b?.z ?? FAR_AWAY,
      yaw: b?.yaw ?? 0,
      eyeHeight: eyeB,
      animation: b?.anim ?? 'idle',
      hidden: b?.hidden,
      // Sa lampe (niveau -2) : faisceau dans la direction où il regarde
      torch: b?.lamp,
      beam: b?.lamp && b.beam ? { yaw: b.yaw, pitch: b.beamPitch ?? -0.08, power: b.beam } : undefined,
    })

    camera.position.set(...pose.pos)
    if (pose.shake) {
      camera.position.x += Math.sin(now * 23) * pose.shake + Math.sin(now * 51) * pose.shake * 0.5
      camera.position.y += Math.sin(now * 31) * pose.shake
    }
    camera.lookAt(...pose.look)
    if (Math.abs(camera.fov - pose.fov) > 0.01) {
      camera.fov = pose.fov
      camera.updateProjectionMatrix()
    }

    trackFootsteps(a, stepsA.current, camera)
    trackFootsteps(b, stepsB.current, camera)

    // Surimpression
    let black = shot.black ? 1 : 0
    if (shot.fadeIn) black = Math.max(black, 1 - t / shot.fadeIn)
    if (shot.fadeOut) black = Math.max(black, 1 - (shot.duration - t) / shot.fadeOut)
    if (shot.blackFrom !== undefined && t >= shot.blackFrom) black = 1
    if (shot.blacks?.some(([from, to]) => t >= from && t < to)) black = 1
    if (t0.current === null) black = 1
    const flash = Math.max(
      0,
      ...(shot.flashes ?? []).map((at) => {
        const k = 1 - (t - at) / FLASH_DURATION
        return t >= at && k > 0 ? k * k : 0
      }),
    )
    const started = t0.current !== null
    // Jauge de la lampe : seulement dans les plans qui la demandent
    document.body.classList.toggle('trailer-hud', started && Boolean(shot.hud))
    // Invite d'interaction du jeu : seulement dans les plans qui la demandent
    document.body.classList.toggle('trailer-prompt', started && Boolean(shot.prompt))
    // Texte du shot, sinon de la piste globale (sur plusieurs shots courts)
    const globalCaption = CAPTIONS.find((c) => time >= c.from && time <= c.to)
    const caption: { text: string; from: number; to: number; global?: boolean; fade?: number } | null =
      shot.caption ?? (globalCaption ? { ...globalCaption, global: true } : null)
    // Copie de l'écran de chargement : même taille de fichiers que le vrai
    const loading = started ? (shot.loading?.(t) ?? null) : null
    const totalBytes = getLoadingSnapshot().totalBytes || 50_000_000
    setTrailerLoading(
      loading && {
        snapshot: { phase: loading.phase, loadedBytes: Math.round(loading.ratio * totalBytes), totalBytes, fromCache: false },
        opacity: Math.round(loading.opacity * 100) / 100,
      },
    )
    setTrailerOverlay({
      black: Math.min(1, Math.max(0, black)),
      flash,
      caption: caption?.text ?? '',
      captionOpacity: started && caption ? fade(caption.global ? time : t, caption.from, caption.to, caption.fade ?? CAPTION_FADE) : 0,
      card: shot.card ?? null,
      cardOpacity: started && shot.card ? fade(t, shot.card.from, shot.card.to, CARD_FADE) : 0,
    })
  }, -1)

  return (
    <>
      <PerspectiveCamera ref={cameraRef} makeDefault fov={60} near={0.05} far={30} />
      <TrailerActor poseRef={poseA} beam={localBeam} lens={() => beamPower(performance.now() / 1000)} />
      <TrailerActor poseRef={poseB} beam={remoteBeam} lens={() => poseB.current?.beam ?? 0} />
      <TrailerMonster poseRef={monsterPose} />
    </>
  )
}

export default TrailerRig
