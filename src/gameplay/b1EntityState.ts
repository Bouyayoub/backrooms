import { B1_GRILLES, DUCT_LOOP_LENGTH, ENTITY, ductDelta, isInB1, type GrilleDef } from './b1Config'
import { onNoise } from './noiseState'

// ENTITÉ 66 (salle B1) : état et comportement, sans le dessin (voir
// Entity66.tsx). Elle vit dans le conduit qui fait le tour de la salle ; sa
// position est une abscisse `s` le long de ce circuit (voir b1Config).
//
// Phases :
// - roam    : elle erre lentement, sans bruit ;
// - hunt    : un bruit l'a alertée, elle file vers la grille la plus proche
//             (seule phase où on l'entend ramper) ;
// - lurk    : arrivée, elle attend, immobile, et écoute ;
// - rattle  : arrivée très agitée, elle secoue la grille ;
// - peek    : après chaque secousse, elle surgit derrière la grille ;
// - retreat : elle repart à l'autre bout du conduit et se calme un moment.
//
// Chaque joueur fait tourner sa propre Entité à partir des mêmes bruits (les
// siens et ceux de l'autre, voir noiseState) : elles se comportent pareil,
// à de petits décalages près. Rien n'y est mortel.

export type EntityPhase = 'roam' | 'hunt' | 'lurk' | 'rattle' | 'peek' | 'retreat'

export const entity = {
  s: DUCT_LOOP_LENGTH * 0.6,
  targetS: DUCT_LOOP_LENGTH * 0.6,
  phase: 'roam' as EntityPhase,
  phaseTime: 0,
  agitation: 0,
  grille: null as GrilleDef | null,
  // Temps restant avant de pouvoir être alertée de nouveau
  cooldown: 0,
  // Debug : se montrer à la prochaine grille atteinte
  forcePeek: false,
  // Vitesse actuelle (m/s), pour le son du rampement
  speed: 0,
  roamWait: 2,
}

export function setEntityPhase(phase: EntityPhase) {
  entity.phase = phase
  entity.phaseTime = 0
}

export function nearestGrille(x: number, z: number) {
  let best = B1_GRILLES[0]
  let bestDistance = Infinity
  for (const grille of B1_GRILLES) {
    const d = Math.hypot(grille.x - x, grille.z - z)
    if (d < bestDistance) {
      bestDistance = d
      best = grille
    }
  }
  return best
}

// Elle part vers une grille
export function huntToward(grille: GrilleDef) {
  entity.grille = grille
  entity.targetS = grille.s
  if (entity.phase !== 'hunt') setEntityPhase('hunt')
}

// Les bruits faits dans la salle l'agitent
onNoise((noise) => {
  if (!isInB1(noise.x, noise.z)) return
  entity.agitation = Math.min(1.5, entity.agitation + noise.force * ENTITY.GAIN)
  if (entity.cooldown > 0 || entity.agitation < ENTITY.ALERT) return
  // (en repli aussi : une fois le délai de calme écoulé, un bruit la rappelle)
  if (entity.phase !== 'rattle' && entity.phase !== 'peek') {
    huntToward(nearestGrille(noise.x, noise.z))
  }
})

// Avance le long du conduit vers targetS ; renvoie true une fois arrivée
export function moveAlongDuct(speed: number, delta: number) {
  const gap = ductDelta(entity.s, entity.targetS)
  const step = speed * delta
  if (Math.abs(gap) <= step) {
    entity.s = entity.targetS
    entity.speed = 0
    return true
  }
  entity.s += Math.sign(gap) * step
  entity.speed = speed
  return false
}
