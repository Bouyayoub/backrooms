import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import * as THREE from 'three'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { ModelBoundary } from '../scene/ModelBoundary'
import { playerPosition } from '../player/playerState'
import { getDeathPhase, getJumpscare, getPhaseElapsed, jumpscareTimes } from './deathState'

const MONSTER_PATH = '/models/monster/monster.glb'

const FLOOR_Y = -ROOM_HEIGHT / 2
// Hors jeu, le monstre attend sous le sol : il reste "visible" pour Three.js
// afin que SceneWarmup compile son shader et envoie ses textures pendant
// l'écran de chargement (sinon : freeze à sa première apparition).
const HIDDEN_Y = -50
const CROSSFADE = 0.15

type MonsterAnimation = 'idle' | 'scream' | 'attack'
type ActionMap = Record<string, THREE.AnimationAction | null>
type AnimationRef = { current: MonsterAnimation | null }

// Hors du composant, comme applyAnimation pour le personnage : bascule vers
// l'animation demandée avec un fondu, seulement si elle change.
function playMonsterAnimation(actions: ActionMap, name: MonsterAnimation, current: AnimationRef) {
  if (current.current === name) return
  const next = actions[name]
  const previous = current.current ? actions[current.current] : null
  if (next) {
    next.reset()
    // Le cri et l'attaque ne se jouent qu'une fois, et restent figés sur
    // leur dernière image s'ils se terminent avant le noir.
    next.setLoop(name === 'idle' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
    next.clampWhenFinished = name !== 'idle'
    next.fadeIn(current.current ? CROSSFADE : 0).play()
  }
  previous?.fadeOut(CROSSFADE)
  current.current = name
}

function MonsterModel() {
  const groupRef = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF(MONSTER_PATH)
  const { actions } = useAnimations(animations, groupRef)
  const current = useRef<MonsterAnimation | null>(null)

  useEffect(() => {
    playMonsterAnimation(actions, 'idle', current)
  }, [actions])

  useFrame(() => {
    const group = groupRef.current
    if (!group) return

    const jumpscare = getJumpscare()
    const t = getPhaseElapsed()
    const { revealAt, attackAt } = jumpscareTimes(jumpscare)
    // N'apparaît qu'à la révélation, et pas quand la cause de la mort
    // dessine sa propre créature
    if (getDeathPhase() !== 'jumpscare' || !jumpscare || jumpscare.hideMonster || t < revealAt) {
      group.position.set(0, HIDDEN_Y, 0)
      playMonsterAnimation(actions, 'idle', current)
      return
    }

    group.position.set(jumpscare.monsterX, jumpscare.floorY ?? FLOOR_Y, jumpscare.monsterZ)
    // Le modèle Mixamo regarde vers +Z : on le tourne vers le joueur
    group.rotation.y = Math.atan2(playerPosition.x - jumpscare.monsterX, playerPosition.z - jumpscare.monsterZ)
    playMonsterAnimation(actions, t >= attackAt ? 'attack' : 'scream', current)
  })

  return (
    <group ref={groupRef} position={[0, HIDDEN_Y, 0]}>
      <primitive object={scene} />
    </group>
  )
}

export function JumpscareMonster() {
  return (
    <ModelBoundary name={MONSTER_PATH}>
      <MonsterModel />
    </ModelBoundary>
  )
}
