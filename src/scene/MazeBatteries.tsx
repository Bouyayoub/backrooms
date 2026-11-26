import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { FLOOR_Y } from './dimensions'
import { setCollider, removeCollider } from './colliders'
import { fitModel } from './fitModel'
import { ModelBoundary } from './ModelBoundary'
import { registerInteractable } from '../interaction/interactionState'
import { playBatteryInsert } from '../audio/soundManager'
import { addBatteryCharge, hasFlashlight, useFlashlightVersion } from '../flashlight/flashlightState'
import { BATTERY_PICKUP_CHARGE } from '../flashlight/flashlightConfig'
import { BATTERY_RADIUS, LooseBattery } from '../flashlight/LooseBattery'
import {
  BOX_DEPTH,
  getBatterySpots,
  isSlotAvailable,
  slotToTake,
  stepMazeBatteries,
  takeBatteries,
  useMazeBatteriesVersion,
  type BatterySpot,
} from '../gameplay/mazeBatteries'
import { useMaze } from '../gameplay/mazeState'

// LES POINTS DE PILES DU LABYRINTHE DU -2 (placement et règles :
// gameplay/mazeBatteries). Un carton contre le mur du fond de la case, avec
// deux paires de piles dessus : une pour chaque joueur.

const CARDBOARD_PATH = '/models/props/cardboard_box.glb'
const BOX_HEIGHT = 0.42
const BOX_WIDTH = 0.55
// Paires de piles sur le carton (x local), une par joueur
const SLOT_X = [-0.13, 0.13]

function Carton() {
  const { scene } = useGLTF(CARDBOARD_PATH)
  const model = useMemo(() => fitModel(scene, { height: BOX_HEIGHT, width: BOX_WIDTH, depth: BOX_DEPTH }), [scene])
  return <primitive object={model} />
}

function Spot({ spot }: { spot: BatterySpot }) {
  useFlashlightVersion()
  useMazeBatteriesVersion()
  const owned = hasFlashlight()
  const canTake = owned && slotToTake(spot.id) !== null

  // Obstacle bas (carton tourné d'un quart de tour ou non)
  useEffect(() => {
    const across = Math.abs(Math.sin(spot.yaw)) > 0.5
    const halfX = (across ? BOX_DEPTH : BOX_WIDTH) / 2
    const halfZ = (across ? BOX_WIDTH : BOX_DEPTH) / 2
    const id = `maze-battery-box-${spot.id}`
    setCollider(id, { minX: spot.x - halfX, maxX: spot.x + halfX, minZ: spot.z - halfZ, maxZ: spot.z + halfZ, topY: FLOOR_Y + BOX_HEIGHT })
    return () => removeCollider(id)
  }, [spot])

  // Devant du carton : on s'en approche pour prendre les piles
  useEffect(() => {
    if (!canTake) return
    return registerInteractable({
      id: `maze-battery-${spot.id}`,
      x: spot.x + Math.sin(spot.yaw) * 0.45,
      z: spot.z + Math.cos(spot.yaw) * 0.45,
      maxDistance: 1.6,
      label: 'Prendre des piles',
      onInteract: () => {
        if (takeBatteries(spot.id)) {
          addBatteryCharge(BATTERY_PICKUP_CHARGE)
          playBatteryInsert()
        }
      },
    })
  }, [spot, canTake])

  const top = BOX_HEIGHT + BATTERY_RADIUS
  return (
    <group position={[spot.x, FLOOR_Y, spot.z]} rotation={[0, spot.yaw, 0]}>
      <ModelBoundary name={CARDBOARD_PATH}>
        <Carton />
      </ModelBoundary>
      {SLOT_X.map((x, slot) =>
        isSlotAvailable(spot.id, slot) ? (
          <group key={slot} position={[x, top, 0.02]}>
            <LooseBattery position={[0, 0, 0]} rotation={[0, 0.3, Math.PI / 2]} />
            <LooseBattery position={[0.02, 0, 0.05]} rotation={[0, -0.25, Math.PI / 2]} />
          </group>
        ) : null,
      )}
    </group>
  )
}

export function MazeBatteries() {
  const maze = useMaze()
  const spots = getBatterySpots(maze)
  useFrame(() => stepMazeBatteries())
  return (
    <>
      {spots.map((spot) => (
        <Spot key={`${maze.seed}-${spot.id}`} spot={spot} />
      ))}
    </>
  )
}
