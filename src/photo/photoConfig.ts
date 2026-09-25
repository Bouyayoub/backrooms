// Marges du cadre du viseur, en pourcentage de l'écran. Source unique : le
// viseur (Viewfinder) s'en sert pour dessiner le cadre, et la capture
// (PhotoCapture) pour recadrer la photo exactement sur ce qui est dedans.
export const FRAME_INSET = { x: 10, y: 12 }

// Nombre maximum de photos dans l'appareil en même temps. Comme le joueur ne
// sait pas si une photo comptera, chaque photo de leurre lui coûte une place.
export const MAX_PHOTOS = 12
