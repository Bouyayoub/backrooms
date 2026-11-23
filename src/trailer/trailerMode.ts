// TEMPORAIRE, dev uniquement : mode "tournage" du trailer.
//
//   http://localhost:5173/?trailer
//
// Le joueur n'est plus piloté au clavier : deux personnages (A et B) et une
// caméra de cinéma suivent le scénario de shots.ts, dans le vrai décor et
// avec les vraies énigmes. L'enregistrement image par image se fait de
// l'extérieur (tools/trailer/capture-trailer.mjs), qui contrôle le temps du navigateur :
// voir les commentaires de TrailerRig.tsx.
export const TRAILER_MODE = import.meta.env.DEV && new URLSearchParams(window.location.search).has('trailer')

if (TRAILER_MODE) document.body.classList.add('trailer-mode')
