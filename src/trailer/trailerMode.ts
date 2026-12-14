// TEMPORAIRE, dev uniquement : mode "tournage" du trailer.
//
//   http://localhost:5173/?trailer
//
// Le joueur n'est plus piloté au clavier : deux personnages (A et B) et une
// caméra de cinéma suivent le scénario de shots.ts, dans le vrai décor et
// avec les vraies énigmes. L'enregistrement image par image se fait de
// l'extérieur (tools/trailer/capture-trailer.mjs), qui contrôle le temps du navigateur :
// voir les commentaires de TrailerRig.tsx.
const params = new URLSearchParams(window.location.search)
export const TRAILER_MODE = import.meta.env.DEV && params.has('trailer')

// Trailer de sortie : le même scénario filmé deux fois, à la 3e personne
// derrière A (&pov=a, l'écran du PC) ou derrière B (&pov=b, l'écran du
// téléphone). &touch : commandes tactiles affichées (vue téléphone).
export const TRAILER_POV: 'a' | 'b' = params.get('pov') === 'b' ? 'b' : 'a'
export const TRAILER_TOUCH = TRAILER_MODE && params.has('touch')
// &scene=decor : le décor seul (fond du montage), sans personnage
export const TRAILER_SCENE = params.get('scene') ?? 'rencontre'

if (TRAILER_MODE) document.body.classList.add('trailer-mode', `trailer-pov-${TRAILER_POV}`)
if (TRAILER_TOUCH) document.body.classList.add('trailer-touch')
