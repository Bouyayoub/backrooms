import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import {
  MODEL_PATH,
  MODEL_SCALE,
  MODEL_ROTATION_Y,
  type AnimationName,
  initAnimation,
  applyAnimation,
} from '../player/characterModelShared'
import { ROOM_HEIGHT } from '../scene/dimensions'

// Les "acteurs" du trailer : deux personnages et le monstre, placés à
// chaque image par TrailerRig (via les refs de pose), sans aucune logique
// de déplacement à eux.

const FLOOR_Y = -ROOM_HEIGHT / 2
const MONSTER_PATH = '/models/monster/monster.glb'

// Même convention que le joueur : yaw = 0 regarde vers -Z
export type ActorPose = { x: number; z: number; yaw: number; anim: AnimationName }
export type PoseRef = { current: ActorPose | null }

export function TrailerActor({ poseRef }: { poseRef: PoseRef }) {
  const groupRef = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF(MODEL_PATH)
  // Deux personnages : chacun son squelette (voir RemotePlayer)
  const model = useMemo(() => cloneSkinned(scene), [scene])
  const { actions } = useAnimations(animations, groupRef)
  const current = useRef<AnimationName | null>(null)

  useEffect(() => {
    initAnimation(actions, current)
  }, [actions])

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const pose = poseRef.current
    group.visible = pose !== null
    if (!pose) return
    group.position.set(pose.x, FLOOR_Y, pose.z)
    group.rotation.y = pose.yaw
    applyAnimation(actions, pose.anim, current)
  })

  return (
    <group ref={groupRef}>
      <primitive object={model} scale={MODEL_SCALE} rotation={[0, MODEL_ROTATION_Y, 0]} />
    </group>
  )
}

export type MonsterPose = { x: number; z: number; yaw: number; anim: 'idle' | 'scream' }
export type MonsterPoseRef = { current: MonsterPose | null }

// Le monstre, pour une brève apparition. Sa propre copie du modèle : celui
// du jumpscare (JumpscareMonster) reste sous le sol, piloté par la mort.
export function TrailerMonster({ poseRef }: { poseRef: MonsterPoseRef }) {
  const groupRef = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF(MONSTER_PATH)
  const model = useMemo(() => cloneSkinned(scene), [scene])
  const { actions } = useAnimations(animations, groupRef)
  const current = useRef<string | null>(null)

  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    const pose = poseRef.current
    if (!pose) {
      group.position.set(0, -50, 0)
      return
    }
    group.position.set(pose.x, FLOOR_Y, pose.z)
    group.rotation.y = pose.yaw
    if (current.current !== pose.anim) {
      const next = actions[pose.anim]
      if (next) {
        next.reset()
        next.setLoop(pose.anim === 'idle' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
        next.clampWhenFinished = true
        next.play()
      }
      if (current.current) actions[current.current]?.stop()
      current.current = pose.anim
    }
  })

  return (
    <group ref={groupRef} position={[0, -50, 0]}>
      <primitive object={model} />
    </group>
  )
}
