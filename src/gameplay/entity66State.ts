import { broadcastEvent, getConnectionRole, getConnectionStatus, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { onNoise } from './noiseState'
import { getRemoteState } from '../network/remotePlayerState'
import type { GrilleDef, VentDuct } from './ventDuct'

// ENTITÉ 66 : état et comportement, sans le dessin (voir Entity66.tsx).
// Elle vit dans le conduit qui fait le tour de sa salle ; sa position est
// une abscisse `s` le long de ce circuit (voir ventDuct). Une Entité par
// salle de l'aile technique (B1, B2), chacune à son conduit.
//
// Phases :
// - roam    : elle erre lentement, sans bruit ;
// - hunt    : un bruit l'a alertée, elle file vers la grille la plus proche
//             (seule phase où on l'entend ramper) ;
// - lurk    : arrivée, elle attend, immobile, et écoute ;
// - rattle  : arrivée très agitée, elle secoue la grille ;
// - peek    : après chaque secousse, elle surgit derrière la grille et
//             fixe la salle ;
// - attack  : (salle mortelle seulement) un bruit fort tout près d'elle
//             pendant qu'elle fixe : elle sort du conduit et tue ;
// - retreat : elle repart à l'autre bout du conduit et se calme un moment.
//
// Deux façons de la faire vivre à deux joueurs :
// - locale (B1, rien de mortel) : chaque joueur fait tourner sa propre
//   Entité à partir des mêmes bruits (les siens et ceux de l'autre, voir
//   noiseState) : elles se comportent pareil, à de petits décalages près ;
// - partagée (B2, mortelle) : l'hôte (ou le joueur seul) décide de tout et
//   envoie l'état ; l'invité ne fait que suivre. Les deux voient la même
//   chose, et c'est l'hôte qui décide qui meurt.

export const ENTITY_DEFAULTS = {
  // L'agitation monte à chaque bruit entendu dans la salle (force × GAIN)
  // et redescend d'elle-même (DECAY par seconde). Au-dessus de ALERT, elle
  // file vers la grille la plus proche du dernier bruit ; si elle y arrive
  // encore très agitée (RATTLE), elle secoue la grille
  GAIN: 0.32,
  DECAY: 0.14,
  ALERT: 0.25,
  RATTLE: 0.6,
  ROAM_SPEED: 0.45,
  HUNT_SPEED: 4.2,
  RETREAT_SPEED: 2.2,
  // Secousse : elle surgit dès que le joueur regarde la grille (après
  // RATTLE_MIN de secousse), sinon au bout de RATTLE_TIME
  RATTLE_MIN: 0.6,
  RATTLE_TIME: 2.2,
  // Apparition (secondes depuis son début) : jaillissement, clignement,
  // départ, fin
  PEEK_EYES_IN: 0.3,
  PEEK_SURGE: 0.18,
  PEEK_BLINK: 2.2,
  PEEK_LEAVE: 3.2,
  PEEK_TIME: 4.2,
  // Calme imposé après une apparition (un bruit peut ensuite la rappeler)
  COOLDOWN: 6,
  // Conditions pour surgir plus tôt : grille à moins de PEEK_DISTANCE et à
  // moins de PEEK_ANGLE (radians) du centre du regard
  PEEK_DISTANCE: 11,
  PEEK_ANGLE: 0.6,
  // Salle mortelle : pendant qu'elle fixe (du jaillissement à son départ),
  // un bruit d'au moins KILL_FORCE (patauger debout, nager, une vanne...)
  // à moins de KILL_RADIUS (à plat) de sa grille la fait sortir. Marcher au
  // sec ou avancer accroupi dans l'eau ne compte pas.
  KILL_RADIUS: 4,
  KILL_FORCE: 0.5,
  // Durée de l'attaque (elle remonte ensuite et remet la grille)
  ATTACK_TIME: 6,
}
export type EntityTuning = typeof ENTITY_DEFAULTS

export type EntityPhase = 'roam' | 'hunt' | 'lurk' | 'rattle' | 'peek' | 'attack' | 'retreat'

// Le joueur tué : 'host' = l'hôte ou le joueur seul, 'guest' = l'invité
export type EntityVictim = 'host' | 'guest'

export type Entity66Def = {
  id: string
  duct: VentDuct
  // Un bruit compte s'il est fait dans la salle
  isInRoom: (x: number, z: number) => boolean
  // Mortelle (et donc partagée : l'hôte décide)
  lethal?: boolean
  tuning?: Partial<EntityTuning>
}

export type Entity66 = ReturnType<typeof createEntity66>

// L'hôte, ou le joueur seul, fait foi
function isAuthority() {
  return getConnectionStatus() !== 'connected' || getConnectionRole() !== 'guest'
}
export function localRole(): EntityVictim {
  return isAuthority() ? 'host' : 'guest'
}

// Envoi régulier de la position par l'hôte, tant qu'elle bouge
const SEND_INTERVAL = 0.25

export function createEntity66(def: Entity66Def) {
  const tuning: EntityTuning = { ...ENTITY_DEFAULTS, ...def.tuning }
  const { duct } = def
  const shared = Boolean(def.lethal)
  const stateEvent = `entity66-${def.id}`
  const lookEvent = `entity66-${def.id}-look`

  const entity = {
    def,
    tuning,
    shared,
    s: duct.loopLength * 0.6,
    targetS: duct.loopLength * 0.6,
    phase: 'roam' as EntityPhase,
    phaseTime: 0,
    agitation: 0,
    grille: null as GrilleDef | null,
    // Temps restant avant de pouvoir être alertée de nouveau
    cooldown: 0,
    // Debug : surgir à la prochaine grille atteinte
    forcePeek: false,
    // Debug : surgir à la grille regardée (traité par Entity66.tsx, qui
    // connaît la caméra)
    debugPeekRequested: false,
    // Vitesse actuelle (m/s), pour le son du rampement
    speed: 0,
    roamWait: 2,
    // L'invité regarde la grille secouée (partagée : reçu par l'hôte)
    remoteLooked: false,
    // Attaque en cours : qui, et où il se tenait
    victim: null as EntityVictim | null,
    victimAt: { x: 0, z: 0 },
    sendTimer: 0,
  }

  function send() {
    if (!shared || !isAuthority() || getConnectionStatus() !== 'connected') return
    broadcastEvent(stateEvent, {
      phase: entity.phase,
      s: entity.s,
      targetS: entity.targetS,
      grille: entity.grille ? entity.grille.index : -1,
      agitation: entity.agitation,
      cooldown: entity.cooldown,
      victim: entity.victim,
      vx: entity.victimAt.x,
      vz: entity.victimAt.z,
    })
  }

  function setPhase(phase: EntityPhase) {
    entity.phase = phase
    entity.phaseTime = 0
    if (phase === 'rattle') entity.remoteLooked = false
    send()
  }

  function nearestGrille(x: number, z: number) {
    let best = duct.grilles[0]
    let bestDistance = Infinity
    for (const grille of duct.grilles) {
      const d = Math.hypot(grille.x - x, grille.z - z)
      if (d < bestDistance) {
        bestDistance = d
        best = grille
      }
    }
    return best
  }

  // Elle part vers une grille
  function huntToward(grille: GrilleDef) {
    entity.grille = grille
    entity.targetS = grille.s
    if (entity.phase !== 'hunt') setPhase('hunt')
    else send()
  }

  // Avance le long du conduit vers targetS ; renvoie true une fois arrivée
  function moveAlongDuct(speed: number, delta: number) {
    const gap = duct.delta(entity.s, entity.targetS)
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

  function startRetreat() {
    // À l'autre bout du conduit, et calmée pour un moment
    entity.targetS = entity.s + duct.loopLength / 2
    entity.agitation = Math.min(entity.agitation, 0.15)
    entity.cooldown = tuning.COOLDOWN
    entity.victim = null
    setPhase('retreat')
  }

  // Elle fixe la salle : du jaillissement jusqu'à son départ
  function isStaring() {
    return entity.phase === 'peek' && entity.phaseTime >= tuning.PEEK_EYES_IN + tuning.PEEK_SURGE && entity.phaseTime < tuning.PEEK_LEAVE
  }

  function startAttack(victim: EntityVictim, x: number, z: number) {
    entity.victim = victim
    entity.victimAt.x = x
    entity.victimAt.z = z
    entity.speed = 0
    setPhase('attack')
  }

  // Les bruits faits dans la salle l'agitent (chez l'hôte seulement si elle
  // est partagée : l'invité suit)
  onNoise((noise) => {
    if (!def.isInRoom(noise.x, noise.z)) return
    if (shared && !isAuthority()) return
    // Salle mortelle : un bruit fort près de la grille pendant qu'elle fixe
    if (def.lethal && isStaring() && entity.grille && noise.force >= tuning.KILL_FORCE) {
      const distance = Math.hypot(noise.x - entity.grille.x, noise.z - entity.grille.z)
      if (distance <= tuning.KILL_RADIUS) {
        startAttack(noise.remote ? 'guest' : 'host', noise.x, noise.z)
        return
      }
    }
    entity.agitation = Math.min(1.5, entity.agitation + noise.force * tuning.GAIN)
    if (entity.cooldown > 0 || entity.agitation < tuning.ALERT) return
    if (entity.phase !== 'rattle' && entity.phase !== 'peek' && entity.phase !== 'attack') {
      huntToward(nearestGrille(noise.x, noise.z))
    }
  })

  if (shared) {
    // Invité : l'état envoyé par l'hôte fait foi
    onSharedEvent(stateEvent, (payload) => {
      if (isAuthority()) return
      const phase = payload.phase as EntityPhase
      if (phase !== entity.phase) {
        entity.phase = phase
        entity.phaseTime = 0
      }
      if (typeof payload.s === 'number') {
        // Petit écart : on laisse filer ; grand écart : on se recale
        if (Math.abs(duct.delta(entity.s, payload.s)) > 1) entity.s = payload.s
      }
      if (typeof payload.targetS === 'number') entity.targetS = payload.targetS
      const index = Number(payload.grille)
      entity.grille = index >= 0 ? (duct.grilles[index] ?? null) : null
      if (typeof payload.agitation === 'number') entity.agitation = payload.agitation
      if (typeof payload.cooldown === 'number') entity.cooldown = payload.cooldown
      entity.victim = payload.victim === 'host' || payload.victim === 'guest' ? payload.victim : null
      entity.victimAt.x = Number(payload.vx) || 0
      entity.victimAt.z = Number(payload.vz) || 0
    })
    // Hôte : l'invité regarde la grille secouée
    onSharedEvent(lookEvent, () => {
      if (entity.phase === 'rattle') entity.remoteLooked = true
    })
    onPeerJoined(() => send())
  }

  // Une fois par image. `looking(grille)` : le joueur local regarde-t-il
  // cette grille (assez près, assez en face) ?
  function step(rawDelta: number, looking: (grille: GrilleDef) => boolean) {
    const delta = Math.min(rawDelta, 0.1)
    entity.phaseTime += delta
    // Elle ne se calme pas tant qu'elle accourt (sinon, venue de l'autre
    // bout du conduit, elle arriverait apaisée et ne secouerait pas la grille)
    if (entity.phase !== 'hunt') entity.agitation = Math.max(0, entity.agitation - tuning.DECAY * delta)
    entity.cooldown = Math.max(0, entity.cooldown - delta)

    if (shared && !isAuthority()) {
      followHost(delta, looking)
      return
    }

    switch (entity.phase) {
      case 'roam': {
        entity.roamWait -= delta
        if (entity.roamWait <= 0) {
          entity.targetS = entity.s + (Math.random() - 0.5) * 12
          entity.roamWait = 4 + Math.random() * 5
          send()
        }
        moveAlongDuct(tuning.ROAM_SPEED, delta)
        break
      }
      case 'hunt': {
        if (moveAlongDuct(tuning.HUNT_SPEED, delta)) {
          setPhase(entity.agitation >= tuning.RATTLE || entity.forcePeek ? 'rattle' : 'lurk')
        }
        break
      }
      case 'lurk': {
        entity.speed = 0
        if (entity.phaseTime > 2) setPhase('roam')
        break
      }
      case 'rattle': {
        entity.speed = 0
        // Après chaque secousse, elle surgit derrière la grille : dès que
        // le joueur (ou l'autre) la regarde, sinon à la fin de la secousse
        const grille = entity.grille
        const looked = entity.phaseTime > tuning.RATTLE_MIN && grille !== null && (looking(grille) || entity.remoteLooked)
        if (entity.forcePeek || looked || entity.phaseTime > tuning.RATTLE_TIME) {
          entity.forcePeek = false
          setPhase('peek')
        }
        break
      }
      case 'peek': {
        entity.speed = 0
        if (entity.phaseTime > tuning.PEEK_TIME) startRetreat()
        break
      }
      case 'attack': {
        entity.speed = 0
        if (entity.phaseTime > tuning.ATTACK_TIME) startRetreat()
        break
      }
      case 'retreat': {
        if (moveAlongDuct(tuning.RETREAT_SPEED, delta) && entity.cooldown <= 0) setPhase('roam')
        break
      }
    }

    // Hôte : position envoyée régulièrement tant qu'elle bouge
    if (entity.speed > 0) {
      entity.sendTimer += delta
      if (entity.sendTimer >= SEND_INTERVAL) {
        entity.sendTimer = 0
        send()
      }
    }
  }

  // Invité : avance vers la cible reçue, à la vitesse de la phase
  function followHost(delta: number, looking: (grille: GrilleDef) => boolean) {
    const speed =
      entity.phase === 'hunt' ? tuning.HUNT_SPEED : entity.phase === 'retreat' ? tuning.RETREAT_SPEED : entity.phase === 'roam' ? tuning.ROAM_SPEED : 0
    if (speed > 0) moveAlongDuct(speed, delta)
    else entity.speed = 0
    // Prévenir l'hôte qu'on regarde la grille secouée (une fois)
    if (entity.phase === 'rattle' && !entity.remoteLooked && entity.phaseTime > tuning.RATTLE_MIN && entity.grille && looking(entity.grille)) {
      entity.remoteLooked = true
      broadcastEvent(lookEvent, {})
    }
  }

  // Debug : elle vient tout de suite secouer cette grille et surgir
  function debugPeekAt(grille: GrilleDef) {
    if (shared && !isAuthority()) return
    entity.forcePeek = true
    entity.cooldown = 0
    entity.agitation = 1.2
    // Tout près, pour ne pas attendre qu'elle fasse le tour
    entity.s = grille.s - 3
    huntToward(grille)
  }

  // Trailer : elle est tout de suite à cette grille, dans cette phase
  // (rattle : elle secoue puis surgit d'elle-même ; attack : `victim` est
  // le joueur visé)
  function trailerStage(grille: GrilleDef, phase: EntityPhase, victim: EntityVictim = 'guest', at?: { x: number; z: number }) {
    entity.grille = grille
    entity.s = grille.s
    entity.targetS = grille.s
    entity.speed = 0
    entity.cooldown = 0
    entity.agitation = 1.2
    entity.forcePeek = false
    if (phase === 'attack') {
      const remote = getRemoteState()
      startAttack(victim, at?.x ?? remote?.x ?? grille.x, at?.z ?? remote?.z ?? grille.z)
    } else setPhase(phase)
  }

  return Object.assign(entity, { step, nearestGrille, isStaring, debugPeekAt, trailerStage })
}
