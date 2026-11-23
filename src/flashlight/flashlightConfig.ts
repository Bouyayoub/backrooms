// Réglages de la lampe torche (niveau -2). Voir flashlightState (règles),
// FlashlightRig (la vraie lumière), FlashlightHud (jauge de batterie).

// Modèle « Flashlight » (MAR.COS., Sketchfab, CC BY 4.0, voir CREDITS.md)
export const FLASHLIGHT_PATH = '/models/props/flashlight.glb'

// Autonomie : secondes d'éclairage d'une batterie pleine
export const BATTERY_DURATION = 180
// En dessous : la lumière faiblit et vacille, la jauge passe au rouge
export const BATTERY_LOW = 0.2
// Charge rendue par une pile trouvée dans le labyrinthe
export const BATTERY_PICKUP_CHARGE = 0.4

// Le faisceau (vraie lumière SpotLight, voir FlashlightRig)
// Demi-angle du cône (radians) : ~22°, un faisceau de lampe de poche
export const BEAM_ANGLE = 0.38
// Part du cône en dégradé vers le bord (0 = disque net, 1 = tout en
// dégradé) : le centre reste plein, comme le point chaud d'une vraie lampe
export const BEAM_PENUMBRA = 0.5
// Portée (m) : au-delà, plus aucune lumière
export const BEAM_DISTANCE = 22
// Intensité (candelas, éclairage physique de Three.js : chute en 1/d²)
export const BEAM_INTENSITY = 120
export const BEAM_COLOR = '#fff1dc'
// Le faisceau vise le point regardé à cette distance devant la caméra
// (3e personne : la lampe est sur la poitrine, pas à la caméra)
export const AIM_DISTANCE = 12
