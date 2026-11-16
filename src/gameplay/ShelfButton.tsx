import * as THREE from 'three'
import { IndustrialButton } from './IndustrialButton'
import { BUTTON_TOP, INDUSTRIAL_BUTTON_HEIGHT, type ButtonSpot } from './buttonPress'

// BOUTON MURAL posé à plat sur une petite tablette fixée au mur. Le doigt de
// l'animation « pushbutton » appuie de haut en bas (voir buttonPress.ts) :
// un bouton plaqué verticalement contre le mur ne collait pas au geste.
// La tablette n'a pas d'obstacle : elle est à hauteur de taille, le cercle
// du joueur bute déjà sur le mur.

export type ShelfButtonDef = {
  // Point du mur (au sol) sous le bouton, et direction du mur vers la salle
  x: number
  z: number
  normal: { x: number; z: number }
  floorY: number
}

const SHELF_DEPTH = 0.26
const SHELF_WIDTH = 0.3
const SHELF_THICKNESS = 0.04
// Centre du bouton, depuis le mur
const BUTTON_OUT = 0.15
// Dessus de la tablette : le capuchon du bouton finit à BUTTON_TOP
const SHELF_TOP = BUTTON_TOP - INDUSTRIAL_BUTTON_HEIGHT

const shelfMaterial = new THREE.MeshStandardMaterial({ color: '#3b4248', metalness: 0.5, roughness: 0.55 })

// Où se trouve le bouton, et d'où l'on appuie (face au mur)
export function shelfButtonSpot(def: ShelfButtonDef): ButtonSpot {
  return {
    x: def.x + def.normal.x * BUTTON_OUT,
    z: def.z + def.normal.z * BUTTON_OUT,
    yaw: Math.atan2(def.normal.x, def.normal.z),
    floorY: def.floorY,
  }
}

export function ShelfButton({ def, isLit }: { def: ShelfButtonDef; isLit: () => boolean }) {
  const yaw = Math.atan2(def.normal.x, def.normal.z)
  // Repère local : -Z = vers le mur (l'avant de celui qui appuie), +Z = vers la salle
  return (
    <group position={[def.x, def.floorY, def.z]} rotation={[0, yaw, 0]}>
      {/* Tablette */}
      <mesh position={[0, SHELF_TOP - SHELF_THICKNESS / 2, SHELF_DEPTH / 2]} material={shelfMaterial}>
        <boxGeometry args={[SHELF_WIDTH, SHELF_THICKNESS, SHELF_DEPTH]} />
      </mesh>
      {/* Équerre sous la tablette, du mur (en bas) jusque sous son avant */}
      <mesh position={[0, SHELF_TOP - 0.12, 0.09]} rotation={[-Math.atan2(0.16, 0.18), 0, 0]} material={shelfMaterial}>
        <boxGeometry args={[0.03, 0.03, 0.24]} />
      </mesh>
      <IndustrialButton position={[0, SHELF_TOP, BUTTON_OUT]} isHeld={isLit} />
    </group>
  )
}
