import { broadcastEvent, getConnectionRole, getConnectionStatus, onPeerJoined } from '../network/connection'
import { onSharedEvent } from '../network/sharedEvents'
import { getRemoteState } from '../network/remotePlayerState'
import { playerPosition, getEyeHeight } from '../player/playerState'
import { isPlayerDead } from '../death/deathState'
import type { ZoneBounds } from '../scene/zoneConfig'
import { onNoise } from './noiseState'

// L'OMBRE AQUATIQUE : état et comportement, sans le dessin (voir
// WaterShadow.tsx). Une Ombre par bassin de l'aile A (A1, la cuve de A2).
// C'est une forme sombre qui glisse sous la surface : elle ne menace que
// les joueurs qui sont DANS l'eau (pieds à plus de IN_WATER_DEPTH sous la
// surface : on y patauge jusqu'à la poitrine, ou on y nage).
//
// Règle de jeu : on ne doit pas rester dans l'eau. Chaque joueur a une
// « exposition » (secondes passées dans l'eau, qui redescend une fois
// sorti). Un bruit dans l'eau (patauger, nager, plonger) la réveille : elle
// sort de son repaire (et même sans bruit, elle finit par venir :
// SILENT_WAKE), mais reste à distance du nageur : elle rôde autour de lui à
// STALK_RADIUS. Peu avant que son exposition atteigne KILL_TIME, elle fonce
// sur lui, se jette dessus et l'entraîne au fond (mort). Sortir de l'eau à
// temps = elle repart.
//
// Phases :
// - dormant  : dans son repaire, invisible ;
// - approach : elle rejoint le cercle où elle rôde, à distance du nageur ;
// - circle   : elle rôde autour de lui, à distance, en s'approchant et
//              s'éloignant un peu ;
// - charge   : CHARGE_TIME avant la fin du délai, elle fonce sur lui ;
// - attack   : elle se jette sur lui (ruée, puis prise) ;
// - leave    : plus personne dans l'eau, elle rentre au repaire.
//
// Partagée, comme l'Entité 66 mortelle : l'hôte (ou le joueur seul) décide
// de tout et envoie l'état ; l'invité ne fait que suivre. C'est l'hôte qui
// décide qui meurt (chez le tué, WaterShadow lance sa mort).

export const SHADOW_DEFAULTS = {
  // Exposition (s) à laquelle elle tue
  KILL_TIME: 7,
  // Réveillée tard (on était déjà depuis longtemps dans l'eau, en silence) :
  // il reste toujours au moins ce délai avant qu'elle tue
  WAKE_GRACE: 2.5,
  // Même sans bruit, rester dans l'eau finit par la réveiller (exposition
  // en secondes) : on ne peut pas attendre dans l'eau en silence
  SILENT_WAKE: 3,
  // Hors de l'eau, l'exposition redescend de tant par seconde (ressortir
  // une seconde ne remet pas le compteur à zéro)
  RECOVERY: 1.5,
  // Plus personne dans l'eau depuis LOSE_TIME : elle repart
  LOSE_TIME: 2,
  // Vitesses (m/s) : limites de l'approche, retour au repaire
  MIN_SPEED: 0.9,
  MAX_SPEED: 2.4,
  LEAVE_SPEED: 1.6,
  // Elle rôde à cette distance du nageur (m), en tournant lentement autour
  // (rad/s) ; son rayon respire de ± STALK_SWAY
  STALK_RADIUS: 4,
  STALK_TURN: 0.35,
  STALK_SWAY: 0.6,
  // Charge : elle fonce CHARGE_TIME (s) avant la fin du délai, au moins à
  // CHARGE_SPEED (m/s), et s'arrête à CHARGE_STOP (m) du nageur pour la ruée
  CHARGE_TIME: 0.9,
  CHARGE_SPEED: 5,
  CHARGE_STOP: 0.9,
  // Ruée finale (s), puis temps passé sur place après la prise
  LUNGE_TIME: 0.45,
  ATTACK_TIME: 4,
}
export type ShadowTuning = typeof SHADOW_DEFAULTS

// Seuls ces bruits la réveillent (un bruit assez fort, fait dans l'eau)
const WAKE_FORCE = 0.5
// Pieds à plus de tant sous la surface : « dans l'eau »
const IN_WATER_DEPTH = 0.5

export type ShadowPhase = 'dormant' | 'approach' | 'circle' | 'charge' | 'attack' | 'leave'
export type ShadowVictim = 'host' | 'guest'

export type WaterShadowDef = {
  id: string
  // Étendue de l'eau où elle nage (et où un joueur est « dans son eau »)
  bounds: ZoneBounds
  // Hauteur de la surface (la cuve de A2 monte et descend)
  surfaceY: () => number
  // Assez d'eau pour elle (cuve de A2 vidée : elle est repartie)
  isActive?: () => boolean
  // Repaire : elle en sort et y retourne (A2 : la bouche de filtration)
  lair: { x: number; z: number }
  tuning?: Partial<ShadowTuning>
}

export type WaterShadow = ReturnType<typeof createWaterShadow>

function isAuthority() {
  return getConnectionStatus() !== 'connected' || getConnectionRole() !== 'guest'
}
export function shadowLocalRole(): ShadowVictim {
  return isAuthority() ? 'host' : 'guest'
}

// Pieds d'un joueur (local ou distant), ou null s'il est hors jeu (mort,
// caché, absent)
export function playerFeet(who: ShadowVictim, out: { x: number; y: number; z: number }) {
  if (who === shadowLocalRole()) {
    if (isPlayerDead()) return false
    out.x = playerPosition.x
    out.z = playerPosition.z
    out.y = playerPosition.y - getEyeHeight()
    return true
  }
  if (getConnectionStatus() !== 'connected') return false
  const remote = getRemoteState()
  if (!remote || remote.hidden) return false
  out.x = remote.x
  out.z = remote.z
  out.y = remote.y - remote.eyeHeight
  return true
}

const SEND_INTERVAL = 0.25
const feet = { x: 0, y: 0, z: 0 }

export function createWaterShadow(def: WaterShadowDef) {
  const tuning: ShadowTuning = { ...SHADOW_DEFAULTS, ...def.tuning }
  const stateEvent = `shadow-${def.id}`
  const isActive = def.isActive ?? (() => true)

  const shadow = {
    def,
    tuning,
    phase: 'dormant' as ShadowPhase,
    phaseTime: 0,
    x: def.lair.x,
    z: def.lair.z,
    // Direction de la tête (radians, 0 = +Z)
    heading: 0,
    speed: 0,
    target: null as ShadowVictim | null,
    // Exposition de chaque joueur (hôte seulement)
    exposure: { host: 0, guest: 0 } as Record<ShadowVictim, number>,
    outOfWaterTime: 0,
    circleAngle: 0,
    victim: null as ShadowVictim | null,
    victimAt: { x: 0, z: 0 },
    lungeFrom: { x: 0, z: 0 },
    // Désactivée (debug)
    disabled: false,
    // Trailer : à chaque image, place l'Ombre à la place de son comportement
    puppet: null as null | ((delta: number) => void),
    sendTimer: 0,
    // Invité : position reçue, vers laquelle il glisse
    received: { x: def.lair.x, z: def.lair.z },
  }

  function inBounds(x: number, z: number) {
    const b = def.bounds
    return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
  }

  // Ce joueur est-il dans son eau ? (pieds écrits dans `feet`)
  function inWater(who: ShadowVictim) {
    if (!playerFeet(who, feet)) return false
    return inBounds(feet.x, feet.z) && feet.y < def.surfaceY() - IN_WATER_DEPTH
  }

  function send() {
    if (!isAuthority() || getConnectionStatus() !== 'connected') return
    broadcastEvent(stateEvent, {
      phase: shadow.phase,
      x: shadow.x,
      z: shadow.z,
      heading: shadow.heading,
      victim: shadow.victim,
      vx: shadow.victimAt.x,
      vz: shadow.victimAt.z,
    })
  }

  function setPhase(phase: ShadowPhase) {
    shadow.phase = phase
    shadow.phaseTime = 0
    send()
  }

  function wake(who: ShadowVictim) {
    if (shadow.phase === 'attack') return
    const limit = tuning.KILL_TIME - tuning.WAKE_GRACE
    if (shadow.exposure[who] > limit) shadow.exposure[who] = limit
    if (shadow.phase === 'dormant') {
      shadow.x = def.lair.x
      shadow.z = def.lair.z
    }
    shadow.target = who
    shadow.outOfWaterTime = 0
    if (shadow.phase !== 'approach' && shadow.phase !== 'circle') setPhase('approach')
  }

  // Un bruit fort fait dans son eau la réveille (hôte seulement)
  onNoise((noise) => {
    if (!isAuthority() || shadow.disabled || !isActive()) return
    if (noise.force < WAKE_FORCE || !inBounds(noise.x, noise.z)) return
    const who: ShadowVictim = noise.remote ? 'guest' : 'host'
    if (!inWater(who)) return
    if (shadow.phase === 'dormant' || shadow.phase === 'leave') wake(who)
  })

  onSharedEvent(stateEvent, (payload) => {
    if (isAuthority()) return
    const phase = payload.phase as ShadowPhase
    if (phase !== shadow.phase) {
      // Réapparition au repaire : on y saute directement
      if (shadow.phase === 'dormant') {
        shadow.x = Number(payload.x) || shadow.x
        shadow.z = Number(payload.z) || shadow.z
      }
      shadow.phase = phase
      shadow.phaseTime = 0
    }
    if (typeof payload.x === 'number') shadow.received.x = payload.x
    if (typeof payload.z === 'number') shadow.received.z = payload.z
    if (typeof payload.heading === 'number') shadow.heading = payload.heading
    shadow.victim = payload.victim === 'host' || payload.victim === 'guest' ? payload.victim : null
    shadow.victimAt.x = Number(payload.vx) || 0
    shadow.victimAt.z = Number(payload.vz) || 0
  })
  onPeerJoined(() => send())

  // Avance vers (tx, tz) à `speed` ; renvoie la distance restante
  function moveToward(tx: number, tz: number, speed: number, delta: number) {
    const dx = tx - shadow.x
    const dz = tz - shadow.z
    const distance = Math.hypot(dx, dz)
    const step = Math.min(distance, speed * delta)
    if (distance > 0.001) {
      shadow.x += (dx / distance) * step
      shadow.z += (dz / distance) * step
      // La tête tourne vers la direction suivie, sans à-coup
      const wanted = Math.atan2(dx, dz)
      let turn = wanted - shadow.heading
      turn = Math.atan2(Math.sin(turn), Math.cos(turn))
      shadow.heading += turn * Math.min(1, delta * 5)
    }
    shadow.speed = delta > 0 ? step / delta : 0
    return distance - step
  }

  function startAttack(victim: ShadowVictim, x: number, z: number) {
    shadow.victim = victim
    shadow.victimAt.x = x
    shadow.victimAt.z = z
    shadow.lungeFrom.x = shadow.x
    shadow.lungeFrom.z = shadow.z
    setPhase('attack')
  }

  function step(rawDelta: number) {
    const delta = Math.min(rawDelta, 0.1)
    shadow.phaseTime += delta

    if (shadow.puppet) {
      shadow.puppet(delta)
      return
    }

    if (!isAuthority()) {
      followHost(delta)
      return
    }

    // Exposition de chacun
    const anyoneIn = { value: false }
    for (const who of ['host', 'guest'] as const) {
      if (inWater(who) && isActive()) {
        shadow.exposure[who] += delta
        anyoneIn.value = true
        const asleep = shadow.phase === 'dormant' || shadow.phase === 'leave'
        if (asleep && !shadow.disabled && shadow.exposure[who] >= tuning.SILENT_WAKE) wake(who)
      } else {
        shadow.exposure[who] = Math.max(0, shadow.exposure[who] - tuning.RECOVERY * delta)
      }
    }

    if ((shadow.disabled || !isActive()) && shadow.phase !== 'dormant' && shadow.phase !== 'leave') {
      setPhase('leave')
    }

    switch (shadow.phase) {
      case 'dormant': {
        shadow.speed = 0
        break
      }
      case 'approach':
      case 'circle':
      case 'charge': {
        shadow.outOfWaterTime = anyoneIn.value ? 0 : shadow.outOfWaterTime + delta
        if (shadow.outOfWaterTime > tuning.LOSE_TIME) {
          shadow.target = null
          setPhase('leave')
          break
        }
        // Cible : le nageur visé s'il est toujours dans l'eau, sinon l'autre
        let who = shadow.target
        if (!who || !inWater(who)) {
          const other: ShadowVictim = who === 'host' ? 'guest' : 'host'
          who = inWater(other) ? other : who
          shadow.target = who
        }
        if (!who || !inWater(who)) {
          // Plus personne : elle ralentit là où elle est
          shadow.speed *= 0.9
          break
        }
        const remaining = tuning.KILL_TIME - shadow.exposure[who]
        const distance = Math.hypot(feet.x - shadow.x, feet.z - shadow.z)
        if (remaining <= 0) {
          startAttack(who, feet.x, feet.z)
          break
        }
        if (shadow.phase !== 'charge' && remaining <= tuning.CHARGE_TIME) setPhase('charge')
        const dx = shadow.x - feet.x
        const dz = shadow.z - feet.z
        const ux = distance > 0.01 ? dx / distance : 0
        const uz = distance > 0.01 ? dz / distance : 1
        if (shadow.phase === 'charge') {
          // Elle fonce droit sur lui, et l'atteint quand le délai expire
          const speed = Math.max(tuning.CHARGE_SPEED, (distance - tuning.CHARGE_STOP) / Math.max(0.1, remaining))
          moveToward(feet.x + ux * tuning.CHARGE_STOP, feet.z + uz * tuning.CHARGE_STOP, speed, delta)
        } else if (shadow.phase === 'approach') {
          // Vers le point du cercle le plus proche (elle recule si elle est
          // trop près : elle garde ses distances)
          const tx = clampX(feet.x + ux * tuning.STALK_RADIUS)
          const tz = clampZ(feet.z + uz * tuning.STALK_RADIUS)
          moveToward(tx, tz, Math.min(tuning.MAX_SPEED, Math.max(tuning.MIN_SPEED, Math.abs(distance - tuning.STALK_RADIUS))), delta)
          if (Math.abs(distance - tuning.STALK_RADIUS) < 0.5 || Math.hypot(tx - shadow.x, tz - shadow.z) < 0.3) {
            shadow.circleAngle = Math.atan2(dx, dz)
            setPhase('circle')
          }
        } else {
          // Elle rôde : tourne lentement autour de lui, à distance
          shadow.circleAngle += tuning.STALK_TURN * delta
          const radius = tuning.STALK_RADIUS + tuning.STALK_SWAY * Math.sin(shadow.phaseTime * 0.8)
          const tx = feet.x + Math.sin(shadow.circleAngle) * radius
          const tz = feet.z + Math.cos(shadow.circleAngle) * radius
          moveToward(clampX(tx), clampZ(tz), tuning.MAX_SPEED * 0.6, delta)
        }
        break
      }
      case 'attack': {
        // Ruée sur la victime, puis elle reste sur place pendant la prise
        const k = Math.min(1, shadow.phaseTime / tuning.LUNGE_TIME)
        const e = k * k
        shadow.x = shadow.lungeFrom.x + (shadow.victimAt.x - shadow.lungeFrom.x) * e
        shadow.z = shadow.lungeFrom.z + (shadow.victimAt.z - shadow.lungeFrom.z) * e
        const dx = shadow.victimAt.x - shadow.lungeFrom.x
        const dz = shadow.victimAt.z - shadow.lungeFrom.z
        if (k < 1 && Math.hypot(dx, dz) > 0.05) shadow.heading = Math.atan2(dx, dz)
        shadow.speed = k < 1 ? 5 : 0
        if (shadow.phaseTime > tuning.ATTACK_TIME) {
          shadow.victim = null
          shadow.exposure.host = 0
          shadow.exposure.guest = 0
          setPhase('leave')
        }
        break
      }
      case 'leave': {
        if (moveToward(def.lair.x, def.lair.z, tuning.LEAVE_SPEED, delta) < 0.05) setPhase('dormant')
        break
      }
    }

    if (shadow.speed > 0) {
      shadow.sendTimer += delta
      if (shadow.sendTimer >= (shadow.phase === 'charge' ? SEND_INTERVAL / 3 : SEND_INTERVAL)) {
        shadow.sendTimer = 0
        send()
      }
    }
  }

  function clampX(x: number) {
    return Math.min(def.bounds.maxX - 0.4, Math.max(def.bounds.minX + 0.4, x))
  }
  function clampZ(z: number) {
    return Math.min(def.bounds.maxZ - 0.4, Math.max(def.bounds.minZ + 0.4, z))
  }

  // Invité : glisse vers la position reçue
  function followHost(delta: number) {
    if (shadow.phase === 'attack') {
      const k = Math.min(1, shadow.phaseTime / tuning.LUNGE_TIME)
      shadow.x += (shadow.victimAt.x - shadow.x) * Math.min(1, k * 0.5 + delta * 8)
      shadow.z += (shadow.victimAt.z - shadow.z) * Math.min(1, k * 0.5 + delta * 8)
      shadow.speed = k < 1 ? 5 : 0
      return
    }
    const before = { x: shadow.x, z: shadow.z }
    const k = Math.min(1, delta * (shadow.phase === 'charge' ? 12 : 4))
    shadow.x += (shadow.received.x - shadow.x) * k
    shadow.z += (shadow.received.z - shadow.z) * k
    shadow.speed = delta > 0 ? Math.hypot(shadow.x - before.x, shadow.z - before.z) / delta : 0
  }

  // Debug : elle arrive tout de suite sur le joueur local et le tue
  function debugAttackLocal() {
    if (!isAuthority()) return
    const who = shadowLocalRole()
    if (!inWater(who)) {
      console.log('[debug] Ombre : il faut être dans l’eau')
      return
    }
    shadow.disabled = false
    shadow.x = feet.x + tuning.STALK_RADIUS
    shadow.z = feet.z
    shadow.exposure[who] = tuning.KILL_TIME - 2.5
    wake(who)
  }

  // Trailer : changement de phase (sons de réveil / de charge joués par la vue)
  function trailerSetPhase(phase: ShadowPhase) {
    if (shadow.phase !== phase) setPhase(phase)
  }

  return Object.assign(shadow, { step, inWater, debugAttackLocal, trailerSetPhase })
}
