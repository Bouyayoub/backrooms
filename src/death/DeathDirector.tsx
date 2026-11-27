import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { ROOM_HEIGHT } from '../scene/dimensions'
import { START_POINT } from '../debug/debugStart'
import { DEV_MODE } from '../debug/devFlag'
import { playerPosition, requestTeleport } from '../player/playerState'
import { MINUS1_RESPAWN, MINUS2_ARRIVAL, isOnMinus1, isOnMinus2 } from '../scene/zoneConfig'
import { setLook } from '../input/lookInput'
import { closeGallery, closeViewfinder } from '../photo/photoState'
import { clearPhotos } from '../photo/photoStore'
import { closeBoard } from '../board/boardState'
import { closePhoneMenu } from '../network/phoneState'
import { playDeathImpact, playMonsterScream, setMonsterBreathing } from '../audio/soundManager'
import {
  consumeRespawnRequest,
  finishDeath,
  getDeathPhase,
  getJumpscare,
  getLockAt,
  getPhaseElapsed,
  jumpscareTimes,
  placeJumpscare,
  startBlackout,
} from './deathState'
import { LOOK_TARGET_HEIGHT, SHAKE_AMPLITUDE } from './jumpscareConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2

// Pilote la chronologie de la mort, image par image (voir deathState et
// jumpscareConfig) : regard forcé vers le monstre, révélation, secousse,
// écran noir, puis réapparition (quand le joueur le demande) au point de
// départ avec l'appareil photo vidé.
// Composant purement logique (il vit dans le Canvas pour useFrame).
export function DeathDirector() {
  // Étapes ponctuelles déjà jouées pour la mort en cours
  const done = useRef({ revealed: false })

  useFrame(() => {
    const phase = getDeathPhase()
    if (phase === 'alive') {
      done.current.revealed = false
      return
    }

    const t = getPhaseElapsed()

    if (phase === 'jumpscare') {
      // Marge : le joueur bouge encore (les battements de cœur du couloir
      // continuent, voir NeonCorridor)
      if (t < getLockAt()) return

      // Tout se bloque : le monstre est placé d'après la position actuelle,
      // et on n'entend plus que sa respiration jusqu'à la révélation
      if (!getJumpscare()) {
        placeJumpscare()
        if (getJumpscare()?.breathing !== false) setMonsterBreathing(true)
        // Plus rien d'ouvert par-dessus la scène (sauf le viseur, si la
        // mise en scène se regarde à travers lui)
        if (!getJumpscare()?.keepViewfinder) closeViewfinder({ putAway: false, force: true })
        closeGallery()
        closeBoard()
        closePhoneMenu()
      }
      const jumpscare = getJumpscare()
      if (!jumpscare) return
      const { revealAt, attackAt, blackoutAt } = jumpscareTimes(jumpscare)

      // Regard forcé vers le visage du monstre (même convention que le
      // joueur : l'avant est (-sin(yaw), -cos(yaw))), secoué pendant
      // l'attaque.
      // Ou regard imposé par la cause de la mort (noyade)
      const imposed = jumpscare.look?.(t)
      if (imposed) {
        setLook(imposed.yaw, imposed.pitch)
      } else {
        const dx = jumpscare.monsterX - playerPosition.x
        const dz = jumpscare.monsterZ - playerPosition.z
        const distance = Math.hypot(dx, dz)
        const yaw = Math.atan2(-dx, -dz)
        const lookY = jumpscare.lookY ?? FLOOR_Y + LOOK_TARGET_HEIGHT
        const pitch = Math.atan2(lookY - playerPosition.y, distance)
        const shake = t >= attackAt ? SHAKE_AMPLITUDE : 0
        setLook(yaw + (Math.random() - 0.5) * 2 * shake, pitch + (Math.random() - 0.5) * 2 * shake)
      }

      if (!done.current.revealed && t >= revealAt) {
        done.current.revealed = true
        jumpscare.onReveal?.()
        setMonsterBreathing(false)
        if (jumpscare.scream) jumpscare.scream()
        else playMonsterScream()
      }

      if (t >= blackoutAt) {
        closeViewfinder({ putAway: false, force: true })
        playDeathImpact()
        startBlackout()
      }
      return
    }

    // Écran noir jusqu'à ce que le joueur clique (voir DeathOverlay), puis
    // retour au point de départ (le spawn, ou le départ de debug choisi
    // dans l'adresse, voir debugStart) ; au niveau -1, à la sortie de
    // l'ascenseur du niveau
    setMonsterBreathing(false)
    if (consumeRespawnRequest()) {
      // Niveau -2 : au pied de l'escalier d'arrivée, dans le hub
      const respawn = isOnMinus1(playerPosition.x)
        ? MINUS1_RESPAWN
        : isOnMinus2(playerPosition.x)
          ? MINUS2_ARRIVAL
          : START_POINT
      requestTeleport(respawn.x, respawn.z)
      setLook(respawn.yaw, 0)
      // Mode dev (TEMPORAIRE) : les photos survivent à la mort, pour ne pas
      // perdre celle du test de la fin (voir endingTest.ts)
      if (!DEV_MODE) clearPhotos()
      finishDeath()
    }
  })

  return null
}
