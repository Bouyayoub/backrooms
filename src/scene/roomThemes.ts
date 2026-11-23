import type { WallSide } from './RoomShell'

// Habillage d'une salle (voir RoomShell) : quelle texture sur les murs et
// le sol. Permet des salles qui ne ressemblent pas aux backrooms jaunes
// (cabine d'ascenseur, niveau -1...) sans dupliquer la construction des
// murs, des ouvertures et des colliders.
//
// Toute texture utilisée ici doit être dans le manifest (assetManifest.ts).

export type SurfaceSkin = {
  texture: string
  // Taille (en mètres) d'une répétition de l'image
  tileSize: number
  // Couleur multipliée à la texture (blanc = texture telle quelle)
  tint?: string
  // Matériau réaliste (textures ambientCG...) : cartes de relief (NormalGL),
  // de rugosité et, si elle varie, de métallisation. `nonMetal` : matière
  // non métallique (céramique...), métallisation à 0. Voir skinMaterial.ts.
  pbr?: { normal: string; roughness: string; metalness?: string; nonMetal?: boolean }
}

export type RoomTheme = {
  wall: SurfaceSkin
  floor: SurfaceSkin
  // Plafond (passé à CeilingGrid) ; absent = plafond des backrooms
  ceiling?: SurfaceSkin
  // Variante pour certains murs (ex. un fond de cabine différent)
  wallBySide?: Partial<Record<WallSide, SurfaceSkin>>
}

// Les backrooms : papier peint jaune et moquette
export const BACKROOMS_THEME: RoomTheme = {
  wall: { texture: '/textures/wall/wall_color.jpg', tileSize: 2 },
  floor: { texture: '/textures/floor/carpet_color.jpg', tileSize: 1.5 },
}

// Cabine de l'ascenseur (textures ambientCG, voir CREDITS.md) : métal
// brossé (Metal055A), tôle striée au sol (DiamondPlate002), plaques au
// plafond (MetalPlates004). Les murs latéraux prennent le métal à coulures
// (Leaking012A, presque blanc : teinté en gris acier) pour varier avec le
// fond et la porte.
const ELEVATOR = '/textures/elevator'
export const ELEVATOR_METAL: SurfaceSkin = {
  texture: `${ELEVATOR}/brushed_metal_color.jpg`,
  tileSize: 1.5,
  pbr: { normal: `${ELEVATOR}/brushed_metal_normal.jpg`, roughness: `${ELEVATOR}/brushed_metal_roughness.jpg` },
}
export const ELEVATOR_SIDE_METAL: SurfaceSkin = {
  texture: `${ELEVATOR}/brushed_metal_color2.jpg`,
  tileSize: 1.5,
  tint: '#9aa1a8',
  pbr: { normal: `${ELEVATOR}/brushed_metal2_normal.jpg`, roughness: `${ELEVATOR}/brushed_metal2_roughness.jpg` },
}
export const ELEVATOR_THEME: RoomTheme = {
  wall: ELEVATOR_METAL,
  floor: {
    texture: `${ELEVATOR}/floor_plate_color.jpg`,
    tileSize: 1,
    pbr: {
      normal: `${ELEVATOR}/floor_plate_normal.jpg`,
      roughness: `${ELEVATOR}/floor_plate_roughness.jpg`,
      metalness: `${ELEVATOR}/floor_plate_metalness.jpg`,
    },
  },
  // Plaques de métal : l'image en contient 8 × 8, soit des plaques de 25 cm
  ceiling: {
    texture: `${ELEVATOR}/ceiling_color.jpg`,
    tileSize: 2,
    pbr: { normal: `${ELEVATOR}/ceiling_normal.jpg`, roughness: `${ELEVATOR}/ceiling_roughness.jpg` },
  },
  wallBySide: { minX: ELEVATOR_SIDE_METAL, maxX: ELEVATOR_SIDE_METAL },
}

// Niveau -1 : les "poolrooms", carrelage blanc brillant partout (murs, sol,
// plafond). L'image contient 8 × 8 carreaux : carreaux de 15 cm.
const POOL_TILES: SurfaceSkin = {
  texture: '/textures/pool/pool_tiles_color.jpg',
  tileSize: 1.2,
  pbr: {
    normal: '/textures/pool/pool_tiles_normal.jpg',
    roughness: '/textures/pool/pool_tiles_roughness.jpg',
    nonMetal: true,
  },
}
export const POOL_THEME: RoomTheme = {
  wall: POOL_TILES,
  floor: POOL_TILES,
  ceiling: POOL_TILES,
}

// Conduit de l'énigme 3 : tôles rivetées (MetalPlates001, ambientCG, voir
// CREDITS.md) sur les parois, le sol et le plafond bas. Rendu mat (sans
// `pbr`) : le conduit n'a pas de plafonnier, un vrai métal n'y refléterait
// rien et paraîtrait noir.
const DUCT_METAL: SurfaceSkin = { texture: '/textures/duct/metal_color.jpg', tileSize: 1.5 }
export const DUCT_THEME: RoomTheme = {
  wall: DUCT_METAL,
  floor: DUCT_METAL,
  ceiling: DUCT_METAL,
}

// Béton brut (Concrete034, ambientCG, voir CREDITS.md) : tunnel et escalier
// de la sortie des poolrooms vers le niveau -2. Rendu mat : endroits
// sombres, sans plafonnier
export const CONCRETE_SKIN: SurfaceSkin = { texture: '/textures/concrete/concrete_color.jpg', tileSize: 2.5, tint: '#8d8a83' }

// Niveau -2 (conduits souterrains) : béton brut partout, sol un peu plus
// sombre (poussière, humidité). Rendu mat (Lambert) : salles très sombres
const MINUS2_FLOOR: SurfaceSkin = { ...CONCRETE_SKIN, tint: '#6c6963' }
export const MINUS2_THEME: RoomTheme = {
  wall: CONCRETE_SKIN,
  floor: MINUS2_FLOOR,
  ceiling: { ...CONCRETE_SKIN, tint: '#77746e' },
}
