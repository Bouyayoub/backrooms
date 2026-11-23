import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { playerPosition } from '../player/playerState'
import { getRemoteState } from '../network/remotePlayerState'
import { isDarkZoneAt } from './darkZones'
import { isPlayerDead } from '../death/deathState'
import { FLOOR_Y } from '../scene/dimensions'
import { playButtonClick } from '../audio/soundManager'
import { beamPower, stepFlashlight } from './flashlightState'
import { localBeam, remoteBeam } from './chestFlashlight'
import { AIM_DISTANCE, BEAM_ANGLE, BEAM_COLOR, BEAM_DISTANCE, BEAM_INTENSITY, BEAM_PENUMBRA } from './flashlightConfig'

// LES FAISCEAUX DES LAMPES TORCHES : deux vraies lumières SpotLight (la
// sienne, celle de l'autre joueur), montées dès le départ et jamais
// retirées (comme le pool du plafond : changer le nombre de lumières =
// recompiler tous les shaders = freeze). Éteintes, elles ont une intensité
// nulle.
//
// Un SpotLight éclaire un CÔNE : seul ce qui est dedans reçoit de la
// lumière ; là où le cône touche un mur ou le sol, il dessine un disque
// (une ellipse vue de biais). Le bord du cône est adouci (penumbra) : plein
// éclat au centre, qui s'estompe vers le bord, comme le point chaud d'une
// vraie lampe. Au-delà, rien n'est éclairé.
//
// Pas d'ombres projetées : activer les ombres de cette lumière rendait
// noirs tous les matériaux éclairés de la scène (testé le 2026-11-23). À
// retenter pour le labyrinthe si besoin (les murs devraient alors aussi
// projeter des ombres, sinon le faisceau les traverse).

const cameraPosition = new THREE.Vector3()
const cameraDirection = new THREE.Vector3()
const aimPoint = new THREE.Vector3()

export function FlashlightRig() {
  const localRef = useRef<THREE.SpotLight>(null)
  const remoteRef = useRef<THREE.SpotLight>(null)

  useFrame(({ camera, clock }, delta) => {
    // --- Sa propre lampe
    const changed = stepFlashlight(Math.min(delta, 0.1), isDarkZoneAt(playerPosition.x, playerPosition.z) && !isPlayerDead())
    if (changed) playButtonClick()

    // Direction : de la vitre vers le point regardé (au centre de l'écran,
    // AIM_DISTANCE devant la caméra)
    camera.getWorldPosition(cameraPosition)
    camera.getWorldDirection(cameraDirection)
    // Regard vers le bas : on vise le point du sol regardé, s'il est plus
    // proche (sinon le faisceau partirait au loin, sous le sol)
    let aimDistance = AIM_DISTANCE
    if (cameraDirection.y < -0.01) aimDistance = Math.min(aimDistance, (FLOOR_Y - cameraPosition.y) / cameraDirection.y)
    aimPoint.copy(cameraPosition).addScaledVector(cameraDirection, aimDistance)
    if (!localBeam.placed) localBeam.lens.copy(playerPosition).y -= 0.35
    localBeam.dir.subVectors(aimPoint, localBeam.lens).normalize()

    const local = localRef.current
    if (local) {
      local.intensity = BEAM_INTENSITY * beamPower(clock.elapsedTime)
      // Un peu en retrait de la vitre : le cône ne commence pas dans le verre
      local.position.copy(localBeam.lens).addScaledVector(localBeam.dir, -0.05)
      local.target.position.copy(local.position).add(localBeam.dir)
      local.target.updateMatrixWorld()
    }

    // --- Celle de l'autre joueur (direction reçue par le réseau)
    const remote = remoteRef.current
    if (remote) {
      const state = getRemoteState()
      const beam = state?.beam
      if (beam && remoteBeam.placed && !state?.hidden) {
        const cos = Math.cos(beam.pitch)
        remoteBeam.dir.set(-Math.sin(beam.yaw) * cos, Math.sin(beam.pitch), -Math.cos(beam.yaw) * cos)
        remote.intensity = BEAM_INTENSITY * beam.power
        remote.position.copy(remoteBeam.lens).addScaledVector(remoteBeam.dir, -0.05)
        remote.target.position.copy(remote.position).add(remoteBeam.dir)
        remote.target.updateMatrixWorld()
      } else {
        remote.intensity = 0
      }
    }
  })

  return (
    <>
      {[localRef, remoteRef].map((ref, i) => (
        <spotLight
          key={i}
          ref={ref}
          color={BEAM_COLOR}
          intensity={0}
          angle={BEAM_ANGLE}
          penumbra={BEAM_PENUMBRA}
          distance={BEAM_DISTANCE}
          decay={2}
        />
      ))}
    </>
  )
}
