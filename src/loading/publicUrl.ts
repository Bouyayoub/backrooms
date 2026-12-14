// Adresse réelle d'un fichier de public/ à partir de son chemin habituel
// ('/audio/alarm.wav'). Sur Vercel, le jeu est à la racine du site : rien ne
// change. Sur itch.io, il est rangé dans un sous-dossier
// (html-classic.itch.zone/html/<numéro>/index.html) : un chemin qui commence
// par « / » partirait de la racine du site d'itch et donnerait une erreur 404.
// Le build itch.io (npm run build:itch, mode « itch ») retire donc ce « / »
// pour que le chemin parte du dossier du jeu.
const RELATIVE = import.meta.env.MODE === 'itch'

export function publicUrl(path: string) {
  return RELATIVE && path.startsWith('/') ? path.slice(1) : path
}
