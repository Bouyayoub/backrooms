// Réglages des modes de déplacement ajoutés avec les animations Mixamo du
// 2026-11-15 (nage, reptation, atterrissage). Partagés entre
// PlayerController (déplacements) et CharacterModel (vitesse des clips).
// Vitesses natives des clips mesurées sur la planche d'aperçu
// (?animpreview=clip-...&trace=...) : à cette vitesse, mains et pieds ne
// glissent pas.

// NAGE : dès que l'eau est plus profonde que SWIM_WATERLINE, le joueur
// flotte, les pieds à SWIM_WATERLINE sous la surface (la tête et les
// épaules dépassent, comme dans les clips « treadwater » et « swim »).
export const SWIM_WATERLINE = 1.33
export const SWIM_EYE_HEIGHT = 1.45
export const SWIM_SPEED = 0.65
// Le clip « swim » avance de 0,435 m/s : on l'accélère pour suivre
export const SWIM_ANIMATION_SPEED = SWIM_SPEED / 0.435

// RAMPER : sous un plafond trop bas pour rester accroupi (tunnel), on passe
// à plat ventre. On y entre accroupi, en s'approchant de l'entrée.
export const CRAWL_EYE_HEIGHT = 0.45
export const CRAWL_SPEED = 0.5
// En reculant : assis sur les mains (« crawlback »), plus lent
export const CRAWL_BACK_SPEED = 0.35
// Le clip « lowcrawl » (Mixamo « Crawling ») avance de 0,457 m/s
export const CRAWL_ANIMATION_SPEED = CRAWL_SPEED / 0.457
export const CRAWL_BACK_ANIMATION_SPEED = CRAWL_BACK_SPEED / 0.35

// ATTERRISSAGE : après une chute d'au moins LAND_HEIGHT (sommet du saut →
// sol), le joueur se réceptionne (« land ») ; à partir de HARD_LAND_HEIGHT,
// il tombe sur les mains et se relève (« hardland »). Immobile pendant ce
// temps. Un saut sur place (1,17 m) ne déclenche rien.
export const LAND_HEIGHT = 1.6
export const HARD_LAND_HEIGHT = 3.0
export const LAND_TIME_SCALE = 1.3
export const HARD_LAND_TIME_SCALE = 1.15

// PATAUGER : dans une eau plus profonde que WADE_MIN_DEPTH mais où l'on a
// pied (salle B1), on marche moins vite, et chaque pas éclabousse et fait du
// bruit (voir gameplay/noiseState). Accroupi, on avance lentement, sans
// bruit. Les animations ralentissent d'autant (CharacterModel).
export const WADE_MIN_DEPTH = 0.08
export const WADE_SPEED_FACTOR = 0.7
export const WADE_CROUCH_SPEED_FACTOR = 0.38
// Pas plus rapprochés qu'au sec : on lève moins les pieds
export const WADE_STEP_DISTANCE = 1.3
