// Journal des sons pour le mode tournage (voir tools/trailer) : l'outil de
// capture crée window.__audioLog ; chaque lecture, pause ou changement de
// volume y est noté avec son instant, puis mix-trailer.mjs refait la
// bande-son à partir des fichiers. Sans outil de capture (une vraie partie),
// window.__audioLog n'existe pas et rien n'est noté.
// Pendant window.__trailerMute (mises en place du scénario), les lectures ne
// sont pas notées : ces sons ne seront pas dans la bande-son.

export type SoundLogEntry =
  | { type: 'play'; id: string; src: string; volume: number; loop: boolean; offset: number; rate: number }
  | { type: 'vol'; id: string; src: string; volume: number }
  | { type: 'pause'; id: string; src: string }

type LogWindow = Window & { __audioLog?: object[]; __trailerMute?: boolean }

let nextId = 1
// Identifiant d'un lecteur : deux lecteurs du même fichier ne se coupent pas
// l'un l'autre au mixage
export function soundLogId(src: string) {
  return `${src}#${nextId++}`
}

export function logSound(entry: SoundLogEntry) {
  const w = window as LogWindow
  if (!w.__audioLog) return
  if (entry.type !== 'pause' && w.__trailerMute) return
  w.__audioLog.push({ ...entry, t: performance.now() })
}
