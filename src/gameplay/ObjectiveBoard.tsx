import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useTexture } from '@react-three/drei'
import { ROOM_WIDTH, ROOM_HEIGHT } from '../scene/dimensions'
import { registerInteractable } from '../interaction/interactionState'
import { openBoard } from '../board/boardState'
import {
  BOARD_WIDTH,
  BOARD_HEIGHT,
  BOARD_FRAME,
  BOARD_DEPTH,
  BOARD_CORK_DEPTH,
  BOARD_Z,
  BOARD_CENTER_HEIGHT,
  BOARD_INTERACT_DISTANCE,
} from './objectiveBoardConfig'

const FLOOR_Y = -ROOM_HEIGHT / 2
const WALL_X = -ROOM_WIDTH / 2

const frameMaterial = new THREE.MeshStandardMaterial({ color: '#3b2a1a', roughness: 0.7 })

const innerWidth = BOARD_WIDTH - 2 * BOARD_FRAME
const innerHeight = BOARD_HEIGHT - 2 * BOARD_FRAME

// Taille (en unités) d'une répétition de la texture : la texture est carrée
// alors que le fond du tableau est un rectangle, on la répète plutôt que de
// l'étirer.
const CORK_TILE_SIZE = 1.2

export function ObjectiveBoard() {
  const corkMap = useTexture('/textures/board/cork.jpg')

  const corkMaterial = useMemo(() => {
    // Clone : useTexture met la texture d'origine en cache pour toute l'app
    const texture = corkMap.clone()
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(innerWidth / CORK_TILE_SIZE, innerHeight / CORK_TILE_SIZE)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.needsUpdate = true
    return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95 })
  }, [corkMap])

  useEffect(
    () =>
      registerInteractable({
        id: 'objective-board',
        x: WALL_X + BOARD_DEPTH / 2,
        z: BOARD_Z,
        maxDistance: BOARD_INTERACT_DISTANCE,
        label: 'Consulter le tableau',
        onInteract: openBoard,
      }),
    [],
  )

  // Le groupe est tourné de 90° pour que l'avant du tableau (+Z local) regarde
  // vers l'intérieur du couloir (+X), et son dos affleure le mur.
  return (
    <group
      position={[WALL_X + BOARD_DEPTH / 2, FLOOR_Y + BOARD_CENTER_HEIGHT, BOARD_Z]}
      rotation={[0, Math.PI / 2, 0]}
    >
      {/* Le cadre : quatre barres autour du fond de liège */}
      <mesh material={frameMaterial} position={[0, (BOARD_HEIGHT - BOARD_FRAME) / 2, 0]}>
        <boxGeometry args={[BOARD_WIDTH, BOARD_FRAME, BOARD_DEPTH]} />
      </mesh>
      <mesh material={frameMaterial} position={[0, -(BOARD_HEIGHT - BOARD_FRAME) / 2, 0]}>
        <boxGeometry args={[BOARD_WIDTH, BOARD_FRAME, BOARD_DEPTH]} />
      </mesh>
      <mesh material={frameMaterial} position={[-(BOARD_WIDTH - BOARD_FRAME) / 2, 0, 0]}>
        <boxGeometry args={[BOARD_FRAME, innerHeight, BOARD_DEPTH]} />
      </mesh>
      <mesh material={frameMaterial} position={[(BOARD_WIDTH - BOARD_FRAME) / 2, 0, 0]}>
        <boxGeometry args={[BOARD_FRAME, innerHeight, BOARD_DEPTH]} />
      </mesh>

      {/* Le liège, collé contre le mur donc en retrait de la face du cadre */}
      <mesh material={corkMaterial} position={[0, 0, -BOARD_DEPTH / 2 + BOARD_CORK_DEPTH / 2]}>
        <boxGeometry args={[innerWidth, innerHeight, BOARD_CORK_DEPTH]} />
      </mesh>
    </group>
  )
}
