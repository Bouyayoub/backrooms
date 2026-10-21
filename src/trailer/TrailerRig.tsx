import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import type * as THREE from 'three'
import { playerPosition, setEyeHeight, setPlayerGrounded } from '../player/playerState'
import { setRemoteState } from '../network/remotePlayerState'
import { getLoadingSnapshot, setLoadingPhase } from '../loading/loadingState'
import { ensureAmbientStarted, playFootstep } from '../audio/soundManager'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { TrailerActor, TrailerMonster, type MonsterPoseRef, type PoseRef, type ActorPose } from './TrailerActors'
import { setTrailerLoading, setTrailerOverlay } from './TrailerOverlay'
import { SHOTS, TRAILER_DURATION, type Cue, type Shot } from './shots'

// Le "réalisateur" du trailer, à la place de PlayerController (voir
// trailerMode.ts). À chaque image : trouve le shot en cours, déclenche ses
// événements, place la caméra et les acteurs, publie A comme position du
// joueur et B comme joueur distant, met à jour la surimpression.
//
// Le temps vient de performance.now() : le script de capture le remplace par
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
  if (Math.hypot(pose.x - camera.position.x, pose.z - camera.position.z) < FOOTSTEP_HEARING) playFootstep()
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

    // Acteurs
    const a = t0.current === null ? null : (shot.a?.(t) ?? null)
    const b = t0.current === null ? null : (shot.b?.(t) ?? null)
    poseA.current = a
    poseB.current = b
    monsterPose.current = t0.current === null ? null : (shot.monster?.(t) ?? null)

    // A = "le joueur" pour les mécaniques du jeu (plaques, néons, sons...)
    const eyeA = a ? eyeOf(a) : STANDING_EYE
    playerPosition.set(a?.x ?? FAR_AWAY, FLOOR_Y + eyeA, a?.z ?? FAR_AWAY)
    setEyeHeight(eyeA)
    setPlayerGrounded(true)
    // B = le coéquipier connecté
    const eyeB = b ? eyeOf(b) : STANDING_EYE
    setRemoteState({
      x: b?.x ?? FAR_AWAY,
      y: FLOOR_Y + eyeB,
      z: b?.z ?? FAR_AWAY,
      yaw: b?.yaw ?? 0,
      eyeHeight: eyeB,
      animation: b?.anim ?? 'idle',
    })

    // Caméra
    const pose = shot.camera(t)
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
    if (t0.current === null) black = 1
    const flash = Math.max(
      0,
      ...(shot.flashes ?? []).map((at) => {
        const k = 1 - (t - at) / FLASH_DURATION
        return t >= at && k > 0 ? k * k : 0
      }),
    )
    const started = t0.current !== null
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
      caption: shot.caption?.text ?? '',
      captionOpacity: started && shot.caption ? fade(t, shot.caption.from, shot.caption.to, CAPTION_FADE) : 0,
      card: shot.card ?? null,
      cardOpacity: started && shot.card ? fade(t, shot.card.from, shot.card.to, CARD_FADE) : 0,
    })
  }, -1)

  return (
    <>
      <PerspectiveCamera ref={cameraRef} makeDefault fov={60} near={0.05} far={30} />
      <TrailerActor poseRef={poseA} />
      <TrailerActor poseRef={poseB} />
      <TrailerMonster poseRef={monsterPose} />
    </>
  )
}

export default TrailerRig
