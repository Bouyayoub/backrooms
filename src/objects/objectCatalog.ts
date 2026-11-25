import type { Floor } from '../board/objectives'

// LES OBJETS DU DÉCOR, étage par étage : ceux à photographier (`objective` :
// l'objectif du tableau, voir board/objectives) et leurs leurres (sans
// objectif), souvent des sosies. Photographier un leurre ne coûte qu'une
// place dans l'appareil. (Le nounours piégé du -2 est à part : TeddyDecoy.)
//
// Où ils sont : objectSpots (les emplacements) et objectLayout (qui est où).

export type ObjectKind = {
  // Modèle de public/models/, ou forme faite en code (voir CustomObjects)
  model?: string
  custom?: 'stop-sign' | 'tag-no-exit' | 'tag-exit'
  // Plus grande dimension, en mètres
  size: number
  // Basculé d'un quart de tour : couche un modèle dressé (bouée, batte...) ou
  // dresse un modèle couché (horloge murale)
  flat?: boolean
  // À l'envers, pieds en l'air
  upsideDown?: boolean
  // Rotation autour de Y pour que le devant regarde vers +Z
  turn?: number
  // Se pose sur un mur (tags)
  wall?: boolean
  // Partie à cadrer (par défaut tout l'objet) : hauteur au-dessus du sol, rayon
  aim?: { y: number; radius: number }
}

export type WorldObject = {
  // Unique ; gardé dans la progression du joueur : ne pas le changer
  id: string
  floor: Floor
  objective?: string
  kind: ObjectKind
}

const poly = (name: string, size: number, options: Partial<ObjectKind> = {}): ObjectKind => ({ model: `/models/objects/${name}.glb`, size, ...options })
const prop = (name: string, size: number, options: Partial<ObjectKind> = {}): ObjectKind => ({ model: `/models/props/${name}.glb`, size, ...options })

// La plaque, pas le poteau
const STOP_SIGN: ObjectKind = { custom: 'stop-sign', size: 2.25, aim: { y: 1.95, radius: 0.38 } }

// À photographier
const target = (floor: Floor, id: string, objective: string, kind: ObjectKind): WorldObject => ({ id, floor, objective, kind })
// Leurre
const decoy = (floor: Floor, id: string, kind: ObjectKind): WorldObject => ({ id: `decoy-${id}`, floor, kind })

export const WORLD_OBJECTS: WorldObject[] = [
  // --- Niveau 0 --------------------------------------------------------------
  target(0, 'stop-sign-1', 'stop-sign', STOP_SIGN),
  target(0, 'stop-sign-2', 'stop-sign', STOP_SIGN),
  target(0, 'upside-down-chair-1', 'upside-down-chair', prop('chair', 1, { upsideDown: true })),
  target(0, 'graffiti-tag-1', 'graffiti-tag', { custom: 'tag-no-exit', size: 1.9, wall: true }),
  target(0, 'teddy-bear-1', 'teddy-bear', prop('teddy_bear', 0.45, { turn: Math.PI / 2 })),
  target(0, 'wheelchair-1', 'wheelchair', poly('wheelchair_01', 1.1)),
  target(0, 'television-1', 'television', poly('Television_01', 0.75)),
  target(0, 'grandfather-clock-1', 'grandfather-clock', poly('vintage_grandfather_clock_01', 2.19)),
  target(0, 'suitcase-1', 'suitcase', poly('vintage_suitcase', 0.69)),
  target(0, 'boombox-1', 'boombox', poly('boombox', 0.72)),
  target(0, 'ukulele-1', 'ukulele', poly('Ukulele_01', 0.65, { flat: true })),
  decoy(0, 'wet-floor-sign', poly('WetFloorSign_01', 0.63)),
  decoy(0, 'traffic-cone', prop('traffic_cone', 0.5)),
  decoy(0, 'tag-exit', { custom: 'tag-exit', size: 1.9, wall: true }),
  decoy(0, 'chair', prop('chair', 1)),
  decoy(0, 'school-chair', poly('SchoolChair_01', 1.01)),
  decoy(0, 'wooden-chair', poly('WoodenChair_01', 1.75)),
  decoy(0, 'elephant', poly('carved_wooden_elephant', 0.42)),
  decoy(0, 'storage-cart', poly('industrial_storage_cart', 1.15)),
  decoy(0, 'television', poly('television_02', 0.6)),
  decoy(0, 'microwave', poly('vintage_microwave', 0.75)),
  decoy(0, 'mantel-clock', poly('mantel_clock_01', 0.5)),
  decoy(0, 'wall-clock', prop('wall_clock', 0.5, { flat: true, turn: Math.PI })),
  decoy(0, 'cardboard-box', prop('cardboard_box', 0.6)),
  decoy(0, 'wooden-crate', poly('wooden_crate_01', 0.83)),
  decoy(0, 'cassette-player', poly('cassette_player', 0.35)),
  decoy(0, 'baseball-bat', poly('baseball_bat', 0.91, { flat: true })),

  // --- Niveau -1 -------------------------------------------------------------
  target(-1, 'rubber-duck-1', 'rubber-duck', poly('rubber_duck_toy', 0.36)),
  target(-1, 'rubber-duck-2', 'rubber-duck', poly('rubber_duck_toy', 0.36)),
  target(-1, 'lifebuoy-1', 'lifebuoy', poly('lifebuoy', 0.84, { flat: true })),
  target(-1, 'life-jacket-1', 'life-jacket', poly('life_jacket', 0.99, { flat: true })),
  target(-1, 'bronze-shark-1', 'bronze-shark', poly('bronze_shark_statue', 0.76)),
  target(-1, 'garden-gnome-1', 'garden-gnome', poly('garden_gnome', 0.6)),
  target(-1, 'rubber-boots-1', 'rubber-boots', poly('rubber_boots', 0.42)),
  target(-1, 'plastic-chair-1', 'plastic-chair', poly('plastic_monobloc_chair_01', 0.88)),
  target(-1, 'ship-model-1', 'ship-model', poly('dutch_ship_medium', 1.1)),
  target(-1, 'old-tyre-1', 'old-tyre', poly('old_tyre', 0.65, { flat: true })),
  target(-1, 'watering-can-1', 'watering-can', poly('watering_can_metal_01', 0.55)),
  decoy(-1, 'football', poly('football', 0.3)),
  decoy(-1, 'ocean-buoy', poly('ocean_buoy', 1.6)),
  decoy(-1, 'fishermans-hat', poly('fishermans_hat', 0.45)),
  decoy(-1, 'bronze-whale', poly('bronze_whale_statue', 0.9)),
  decoy(-1, 'bronze-ray', poly('bronze_ray_statue', 0.72)),
  decoy(-1, 'concrete-cat', poly('concrete_cat_statue', 0.45)),
  decoy(-1, 'garden-gloves', poly('garden_gloves_01', 0.42)),
  decoy(-1, 'metal-stool', poly('metal_stool_01', 0.88)),
  decoy(-1, 'treasure-chest', poly('treasure_chest', 0.9)),
  decoy(-1, 'wheel-rim', poly('rusted_wheel_rim_01', 0.52, { flat: true })),
  decoy(-1, 'wooden-bucket', poly('wooden_bucket_01', 0.55)),

  // --- Niveau -2 -------------------------------------------------------------
  target(-2, 'gas-mask-1', 'gas-mask', poly('old_gas_mask', 1, { flat: true })),
  target(-2, 'video-camera-1', 'video-camera', poly('vintage_video_camera', 0.42)),
  target(-2, 'bull-head-1', 'bull-head', poly('bull_head', 0.55)),
  target(-2, 'microscope-1', 'microscope', poly('industrial_microscope', 0.55)),
  target(-2, 'red-jerrycan-1', 'red-jerrycan', poly('metal_jerrycan', 0.5)),
  target(-2, 'toolbox-1', 'toolbox', poly('metal_toolbox', 0.5)),
  target(-2, 'oil-lamp-1', 'oil-lamp', poly('vintage_oil_lamp', 0.75)),
  target(-2, 'metal-detector-1', 'metal-detector', poly('metal_detector', 1.15)),
  decoy(-2, 'marble-bust', poly('marble_bust_01', 0.55)),
  decoy(-2, 'binocular', poly('vintage_binocular', 0.36)),
  decoy(-2, 'horse-head', poly('horse_head', 0.52)),
  decoy(-2, 'lion-head', poly('lion_head', 0.52)),
  decoy(-2, 'microscope', poly('vintage_microscope', 0.48)),
  decoy(-2, 'green-jerrycan', poly('metal_jerrycan_green', 0.52)),
  decoy(-2, 'medical-box', poly('medical_box', 0.55)),
  decoy(-2, 'lantern', poly('Lantern_01', 0.42)),
  decoy(-2, 'spade', poly('rusted_spade_01', 1.1, { flat: true })),
]

export function objectsOf(floor: Floor) {
  return WORLD_OBJECTS.filter((object) => object.floor === floor)
}

// Fichiers à télécharger (voir assetManifest)
export const OBJECT_MODELS = [...new Set(WORLD_OBJECTS.flatMap(({ kind }) => (kind.model?.startsWith('/models/objects/') ? [kind.model] : [])))]
