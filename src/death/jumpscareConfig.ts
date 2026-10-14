// Chronologie du jumpscare (en secondes depuis le début de la mort).
// Réglée d'après l'animation "attack" (Zombie Neck Bite) : le monstre s'y
// jette d'environ 1 m vers l'avant entre 0,5 et 1 s.

// Distance entre le joueur et le monstre au moment où il apparaît
export const JUMPSCARE_MONSTER_DISTANCE = 1.5

// Le joueur garde la main un court instant (il avance encore un peu, son
// cœur bat toujours) avant que tout se bloque, vue forcée en face.
export const LOCK_AT = 0.6
// Puis le noir, bloqué, avec la respiration du monstre (0,9 s réglé par
// l'utilisateur + 2 s ajoutées), avant que le néon se rallume : il est là
export const REVEAL_AT = LOCK_AT + 2.9
// Il crie, puis se jette sur le joueur
export const ATTACK_AT = REVEAL_AT + 0.8
// L'écran passe au noir quand il arrive au visage
export const BLACKOUT_AT = ATTACK_AT + 0.8

// Écran noir : délai avant de pouvoir réapparaître (le temps que les
// textes s'affichent), puis le joueur choisit quand repartir.
export const RESPAWN_PROMPT_DELAY = 1.6

// Puissance du néon qui se rallume pour révéler le monstre, en multiple
// d'un néon normal (1 = même éclat que les autres). Plus haut = monstre
// plus visible. Le néon lui-même ne paraît pas plus blanc au-delà de 1 :
// seule la lumière qu'il projette augmente.
export const REVEAL_LIGHT_POWER = 3.5

// Hauteur visée par le regard forcé (le visage du monstre, penché en avant)
export const LOOK_TARGET_HEIGHT = 1.45
// Secousse de la caméra pendant l'attaque (radians)
export const SHAKE_AMPLITUDE = 0.035
