// Dimensions partagées de la salle/couloir, utilisées par Room et CeilingGrid
// pour rester cohérentes entre elles.
export const ROOM_WIDTH = 8
export const ROOM_HEIGHT = 3
// Le sol est à la même hauteur partout (tout le gameplay y est calé : joueur,
// colliders, objets) ; une salle plus haute ne monte que son plafond.
export const FLOOR_Y = -ROOM_HEIGHT / 2
// Hauteur sous plafond des poolrooms (niveau -1), plus vastes que les
// backrooms : plafond à FLOOR_Y + POOL_ROOM_HEIGHT.
export const POOL_ROOM_HEIGHT = 5
export const ROOM_DEPTH = 46

// La salle de spawn et la salle 2 d'origine ont été conçues avec
// ROOM_DEPTH = 16 (donc une face proche, côté spawn, à +8). En agrandissant
// la profondeur totale pour ajouter la salle à piliers plus loin dans les
// backrooms, toute la boîte s'étire autour de son centre (0,0,0) — sans ce
// décalage, la salle de spawn se retrouverait repoussée au milieu de la
// carte au lieu de rester près de l'entrée. Tout ce qui existait avant
// (spawn, mur séparateur, tableau, téléphone) ajoute ce décalage à sa
// position en Z ; la place en plus apparaît alors uniquement côté profond (-Z).
export const EXISTING_ZONE_OFFSET_Z = ROOM_DEPTH / 2 - 8

// Point de départ du joueur dans la salle de spawn, et de réapparition
// après une mort.
export const SPAWN_POINT = { x: 0, z: 6 + EXISTING_ZONE_OFFSET_Z }

// Taille (en unités) d'une "petite case" du quadrillage dessiné dans la
// texture du plafond (voir CeilingGrid) — une case du papier peint d'origine.
export const CEILING_TILE_SIZE = 0.9

// Épaisseur d'un mur dont on voit la tranche : mur du sas, et murs percés
// d'un passage ou d'une porte (voir RoomShell).
export const WALL_THICKNESS = 0.3

// Distance où le brouillard devient totalement opaque.
export const FOG_NEAR = 5
export const FOG_FAR = 22
