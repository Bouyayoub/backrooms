// Réglages de la lampe torche (niveau -2). Voir flashlightState (règles),
// FlashlightRig (la vraie lumière), FlashlightHud (jauge de batterie).

// Modèle « Flashlight » (MAR.COS., Sketchfab, CC BY 4.0, voir CREDITS.md)
export const FLASHLIGHT_PATH = '/models/props/flashlight.glb'

// Autonomie : secondes d'éclairage d'une batterie pleine
export const BATTERY_DURATION = 180
// En dessous : la lumière faiblit et vacille, la jauge passe au rouge
export const BATTERY_LOW = 0.2
// Charge rendue par les piles trouvées dans le labyrinthe : 40 % (72 s).
// Pas une batterie pleine : il resterait trop facile d'en avoir toujours
// (seul le carton du hub la remplit)
export const BATTERY_PICKUP_CHARGE = 0.4

// Le faisceau (vraie lumière SpotLight, voir FlashlightRig)
// Demi-angle du cône (radians) : ~22°, un faisceau de lampe de poche
export const BEAM_ANGLE = 0.38
// Part du cône en dégradé vers le bord (0 = disque net, 1 = tout en
// dégradé) : le centre reste plein, comme le point chaud d'une vraie lampe
export const BEAM_PENUMBRA = 0.5
// Portée (m) : au-delà, plus aucune lumière
export const BEAM_DISTANCE = 22
// Intensité, et chute avec la distance (1/d^BEAM_DECAY). Une chute plus
// douce que la physique (2) : dans les couloirs de 2,2 m du labyrinthe, les
// murs proches ne sont plus éblouissants et le fond porte un peu plus loin
export const BEAM_INTENSITY = 55
export const BEAM_DECAY = 1.5
// Mur très proche : le faisceau baisse (sinon un disque blanc aveuglant),
// jusqu'à NEAR_DIM_MIN de sa force quand le mur visé est à moins de
// NEAR_DIM_DISTANCE mètres (proportionnel entre les deux)
export const NEAR_DIM_DISTANCE = 3
export const NEAR_DIM_MIN = 0.3
export const BEAM_COLOR = '#fff1dc'
// Le faisceau vise le point regardé à cette distance devant la caméra
// (3e personne : la lampe est sur la poitrine, pas à la caméra)
export const AIM_DISTANCE = 12
