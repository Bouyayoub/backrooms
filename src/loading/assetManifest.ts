import { OBJECT_MODELS } from '../objects/objectCatalog'

// Liste de TOUS les fichiers de public/ dont le jeu a besoin, téléchargés
// d'un coup derrière l'écran de chargement (voir assetLoader). Un fichier
// oublié ici fonctionne quand même — il sera simplement téléchargé à
// l'ancienne, au moment où un composant le demande (avec le risque d'à-coup
// en pleine partie que ce système cherche justement à éviter).
export const ASSET_PATHS = [
  // Modèles 3D
  '/models/character/character.glb',
  '/models/props/teddy_bear.glb',
  // Objets à photographier et leurres des trois étages
  ...OBJECT_MODELS,
  '/models/props/telephone_booth.glb',
  '/models/monster/monster.glb',
  '/models/monster/smiler.glb',
  '/models/props/fluorescent_tube.glb',
  '/models/props/industrial_button.glb',
  // Objets de l'énigme 7 (salles miroir)
  '/models/props/chair.glb',
  '/models/props/traffic_cone.glb',
  '/models/props/fire_extinguisher.glb',
  '/models/props/bucket.glb',
  '/models/props/wall_clock.glb',
  '/models/props/radio.glb',
  '/models/props/potted_plant.glb',
  '/models/props/trash_can.glb',
  '/models/props/cardboard_box.glb',
  '/models/props/desk_lamp.glb',
  '/models/props/alarm_light.glb',
  '/models/props/elevator_keypad.glb',
  // Énigmes 2 et 3 (portes, pupitres, levier, vanne, voyants)
  '/models/props/sliding_door.glb',
  '/models/props/pedestal.glb',
  '/models/props/power_box.glb',
  '/models/props/valve.glb',
  '/models/props/wall_lamp.glb',
  // Plaques de pression (énigmes 1 et 7), socles de l'énigme 7
  '/models/props/pressure_plate.glb',
  '/models/props/nightstand.glb',
  // Appareil photo tenu par le personnage (viseur ouvert)
  '/models/props/photo_camera.glb',
  // Salle A2 du niveau -1 : moteur de la pompe, tuyaux et vanne d'arrivée
  '/models/props/pump_motor.glb',
  '/models/props/pipes.glb',
  // Voyant du circuit de la salle A3
  '/models/props/caged_lamp.glb',
  '/models/props/electric_cables.glb',
  '/models/props/white_board.glb',
  '/models/props/float_container.glb',
  '/models/props/mirror.glb',
  '/models/props/security_light.glb',
  '/models/props/laser_emitter.glb',
  // Lampe torche (niveau -2)
  '/models/props/flashlight.glb',
  // Entité du noir (niveau -2)
  '/models/monster/bacteria.glb',

  // Textures
  '/textures/wall/wall_color.jpg',
  '/textures/floor/carpet_color.jpg',
  '/textures/ceiling/ceiling_color.jpg',
  '/textures/glass/smear_color.jpg',
  '/textures/door/door_color.jpg',
  '/textures/board/cork.jpg',
  '/textures/elevator/brushed_metal_color.jpg',
  '/textures/elevator/brushed_metal_color2.jpg',
  '/textures/elevator/floor_plate_color.jpg',
  '/textures/elevator/ceiling_color.jpg',
  '/textures/elevator/brushed_metal_normal.jpg',
  '/textures/elevator/brushed_metal_roughness.jpg',
  '/textures/elevator/brushed_metal2_normal.jpg',
  '/textures/elevator/brushed_metal2_roughness.jpg',
  '/textures/elevator/floor_plate_normal.jpg',
  '/textures/elevator/floor_plate_roughness.jpg',
  '/textures/elevator/floor_plate_metalness.jpg',
  '/textures/elevator/ceiling_normal.jpg',
  '/textures/elevator/ceiling_roughness.jpg',
  '/textures/pool/pool_tiles_color.jpg',
  '/textures/pool/pool_tiles_normal.jpg',
  '/textures/pool/pool_tiles_roughness.jpg',
  '/textures/pool/water_normal.jpg',
  '/textures/duct/metal_color.jpg',
  '/textures/concrete/concrete_color.jpg',
  '/textures/grate/rusty_metal_color.jpg',
  '/textures/grate/rusty_metal_normal.jpg',
  '/textures/grate/rusty_metal_roughness.jpg',

  // Sons
  '/audio/footstep1.wav',
  '/audio/footstep2.wav',
  '/audio/footstep3.wav',
  '/audio/door_open.wav',
  '/audio/camera_shutter.wav',
  '/audio/light-crackle.wav',
  '/audio/button_click.mp3',
  '/audio/heartbeat.wav',
  '/audio/monster_breathing.wav',
  '/audio/monster_scream.wav',
  '/audio/death_impact.wav',
  '/audio/alarm.wav',
  '/audio/keypad_beep.wav',
  '/audio/keypad_error.mp3',
  '/audio/elevator_ding.wav',
  '/audio/elevator_doors.wav',
  '/audio/elevator_ride.wav',
  '/audio/landing.mp3',
  '/audio/door_close.mp3',
  '/audio/heavy_door_open.mp3',
  '/audio/grate.mp3',
  '/audio/lever.mp3',
  '/audio/puzzle_solved.mp3',
  // Salle A2 du niveau -1
  '/audio/water_flow.mp3',
  '/audio/pump_motor.mp3',
  '/audio/drain_suction.mp3',
  '/audio/valve_squeak.mp3',
  // Salle A3 du niveau -1
  '/audio/flap_latch.mp3',
  '/audio/circuit_buzz.mp3',
  '/audio/system_start.mp3',
  // Salle B1 du niveau -1
  '/audio/water_steps.mp3',
  '/audio/water_drip.mp3',
  '/audio/vent_crawl.mp3',
  '/audio/vent_rattle.mp3',
  '/audio/valve_clang.mp3',
  '/audio/sluice_gate.mp3',
  '/audio/grille_hit.mp3',
  '/audio/grille_splash.mp3',
  '/audio/entity_scream.mp3',
  '/audio/mirror_rotate.mp3',
  // Ombre aquatique (aile A du niveau -1)
  '/audio/shadow_rumble.mp3',
  '/audio/shadow_creature.mp3',
  '/audio/shadow_growl.mp3',
  '/audio/shadow_grab_splash.mp3',
  '/audio/underwater_struggle.mp3',
  '/audio/screen_crack.mp3',
  '/audio/steam_hiss.mp3',
  '/audio/teddy_laugh.mp3',
  '/audio/flashlight_click.mp3',
  '/audio/battery_insert.mp3',
  // Générateur de la salle A3 du niveau -1
  '/audio/generator_hum.mp3',
  // Cinématique et écran de fin
  '/audio/board_pin.mp3',
  '/audio/neon_hum.mp3',
  '/audio/stamp_thud.mp3',
  '/audio/radio_static.mp3',
]

// À INCRÉMENTER à chaque fois qu'un fichier existant de la liste est
// remplacé (même nom, contenu différent) avant une mise en ligne : les
// joueurs qui ont déjà l'ancienne version en mémoire locale la garderaient
// sinon indéfiniment. Ajouter un NOUVEAU fichier ne demande rien de
// particulier (il n'est pas encore en cache, il sera téléchargé).
export const ASSET_CACHE_VERSION = 6
