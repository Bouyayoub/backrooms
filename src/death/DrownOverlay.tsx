import { useEffect, useRef, useSyncExternalStore } from 'react'
import { getDeathPhase, getJumpscare, getLockAt, getPhaseElapsed, jumpscareTimes, subscribeDeath } from './deathState'
import { playScreenCrack, playUnderwaterStruggle } from '../audio/soundManager'
import './DrownOverlay.css'

// EFFET DE NOYADE (mort par l'Ombre aquatique), par-dessus la scène pendant
// la mort, sous l'écran noir. Tout est dessiné en code dans un canvas (pas
// d'image à charger), à partir de l'instant où le joueur est bloqué :
//   0,1 s : il est tiré sous l'eau → voile bleu-vert, bulles, il se débat
//   1,6 s : l'écran se fend d'un coup (éclat blanc), du sang gicle sur la
//           « vitre » et coule, des gouttes d'eau restent collées
//   2,7 s : tout s'assombrit → écran noir de la mort à 3,2 s
// (instants : voir WaterShadow, revealAt = blocage + 1,6 s)

const GRAB_AT = 0.1
const CRACK_AT = 1.6
const FADE_FROM = 2.7
const FADE_TO = 3.2

type Bubble = { x: number; y: number; r: number; speed: number; wobble: number; born: number }
type Drip = { x: number; y: number; width: number; speed: number; max: number }

function isDrowning() {
  return getDeathPhase() === 'jumpscare' && getJumpscare()?.effect === 'drown'
}

export function DrownOverlay() {
  const phase = useSyncExternalStore(subscribeDeath, getDeathPhase)
  if (phase !== 'jumpscare') return null
  return <DrownCanvas />
}

function DrownCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const w = window.innerWidth
    const h = window.innerHeight
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    // Point d'impact de la fissure, et calques préparés une fois
    const impact = { x: w * (0.38 + Math.random() * 0.24), y: h * (0.35 + Math.random() * 0.25) }
    const crack = drawCrack(w, h, impact, true)
    const blood = drawBlood(w, h, impact)
    const drips = makeDrips(w, h, impact)
    const bubbles: Bubble[] = []
    const played = { struggle: false, crack: false }
    let frame = 0
    let last = performance.now()

    const tick = () => {
      frame = requestAnimationFrame(tick)
      const now = performance.now()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      ctx.clearRect(0, 0, w, h)
      if (!isDrowning()) return
      const u = getPhaseElapsed() - getLockAt()
      if (u < GRAB_AT) return

      if (!played.struggle) {
        played.struggle = true
        playUnderwaterStruggle()
        for (let i = 0; i < 45; i++) bubbles.push(newBubble(w, h, u, true))
      }

      // Sous l'eau : voile bleu-vert, plus sombre sur les bords
      const under = Math.min(1, (u - GRAB_AT) / 0.35)
      const tint = ctx.createRadialGradient(w / 2, h * 0.35, h * 0.1, w / 2, h / 2, Math.max(w, h) * 0.75)
      tint.addColorStop(0, `rgba(20, 90, 95, ${0.35 * under})`)
      tint.addColorStop(1, `rgba(2, 18, 22, ${0.85 * under})`)
      ctx.fillStyle = tint
      ctx.fillRect(0, 0, w, h)

      // Bulles qui remontent en ondulant (de moins en moins)
      if (u < CRACK_AT + 0.6 && Math.random() < 0.5) bubbles.push(newBubble(w, h, u, false))
      ctx.lineWidth = 1.5
      for (const b of bubbles) {
        b.y -= b.speed * dt
        const x = b.x + Math.sin((u - b.born) * b.wobble) * 8
        if (b.y < -20) continue
        ctx.strokeStyle = 'rgba(210, 240, 240, 0.55)'
        ctx.beginPath()
        ctx.arc(x, b.y, b.r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
        ctx.beginPath()
        ctx.arc(x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.25, 0, Math.PI * 2)
        ctx.fill()
      }

      // L'écran se fend
      if (u >= CRACK_AT) {
        if (!played.crack) {
          played.crack = true
          playScreenCrack()
        }
        const since = u - CRACK_AT
        // Éclat blanc très bref
        if (since < 0.09) {
          ctx.fillStyle = `rgba(255, 255, 255, ${0.55 * (1 - since / 0.09)})`
          ctx.fillRect(0, 0, w, h)
        }
        ctx.drawImage(crack, 0, 0)
        // Le sang gicle (il s'étale très vite), puis coule
        const spread = Math.min(1, since / 0.12)
        ctx.save()
        ctx.globalAlpha = spread
        ctx.translate(impact.x, impact.y)
        const scale = 0.85 + 0.15 * spread
        ctx.scale(scale, scale)
        ctx.translate(-impact.x, -impact.y)
        ctx.drawImage(blood, 0, 0)
        ctx.restore()
        ctx.lineCap = 'round'
        for (const d of drips) {
          const length = Math.min(d.max, Math.max(0, since - 0.15) * d.speed)
          if (length <= 0) continue
          ctx.strokeStyle = 'rgba(95, 4, 6, 0.9)'
          ctx.lineWidth = d.width
          ctx.beginPath()
          ctx.moveTo(d.x, d.y)
          ctx.lineTo(d.x, d.y + length)
          ctx.stroke()
          ctx.fillStyle = 'rgba(95, 4, 6, 0.95)'
          ctx.beginPath()
          ctx.arc(d.x, d.y + length, d.width * 0.8, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Tout s'assombrit avant l'écran noir
      if (u >= FADE_FROM) {
        ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, (u - FADE_FROM) / (FADE_TO - FADE_FROM))})`
        ctx.fillRect(0, 0, w, h)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  return <canvas ref={canvasRef} className="drown-overlay" />
}

// --- ÉCRAN FENDU + SANG (nounours piégé du -2) -------------------------------------
// Même fissure et même sang que la noyade, sans l'eau : à `crackAt` (s
// depuis la mort), la vitre se fend d'un coup sous l'impact, le sang gicle
// et coule, un voile rouge bat une fois, puis tout s'assombrit jusqu'au noir.

function isCracking() {
  return getDeathPhase() === 'jumpscare' && getJumpscare()?.effect === 'crack'
}

export function CrackOverlay() {
  const phase = useSyncExternalStore(subscribeDeath, getDeathPhase)
  if (phase !== 'jumpscare') return null
  return <CrackCanvas />
}

function CrackCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const w = window.innerWidth
    const h = window.innerHeight
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    // Impact près du centre : là où le nounours frappe
    const impact = { x: w * (0.44 + Math.random() * 0.12), y: h * (0.4 + Math.random() * 0.15) }
    const crack = drawCrack(w, h, impact, false)
    const blood = drawBlood(w, h, impact)
    const drips = makeDrips(w, h, impact)
    const played = { crack: false }
    let frame = 0

    const tick = () => {
      frame = requestAnimationFrame(tick)
      ctx.clearRect(0, 0, w, h)
      const jumpscare = getJumpscare()
      if (!isCracking() || !jumpscare) return
      const crackAt = jumpscare.crackAt ?? 0
      const since = getPhaseElapsed() - crackAt
      if (since < 0) return
      if (!played.crack) {
        played.crack = true
        playScreenCrack()
      }
      // Éclat blanc très bref, puis voile rouge qui bat une fois
      if (since < 0.08) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.6 * (1 - since / 0.08)})`
        ctx.fillRect(0, 0, w, h)
      }
      const pulse = Math.max(0, 1 - Math.abs(since - 0.15) / 0.35)
      if (pulse > 0) {
        ctx.fillStyle = `rgba(120, 0, 0, ${0.35 * pulse})`
        ctx.fillRect(0, 0, w, h)
      }
      ctx.drawImage(crack, 0, 0)
      const spread = Math.min(1, since / 0.1)
      ctx.save()
      ctx.globalAlpha = spread
      ctx.translate(impact.x, impact.y)
      const scale = 0.8 + 0.2 * spread
      ctx.scale(scale, scale)
      ctx.translate(-impact.x, -impact.y)
      ctx.drawImage(blood, 0, 0)
      ctx.restore()
      ctx.lineCap = 'round'
      for (const d of drips) {
        const length = Math.min(d.max, Math.max(0, since - 0.12) * d.speed)
        if (length <= 0) continue
        ctx.strokeStyle = 'rgba(95, 4, 6, 0.9)'
        ctx.lineWidth = d.width
        ctx.beginPath()
        ctx.moveTo(d.x, d.y)
        ctx.lineTo(d.x, d.y + length)
        ctx.stroke()
        ctx.fillStyle = 'rgba(95, 4, 6, 0.95)'
        ctx.beginPath()
        ctx.arc(d.x, d.y + length, d.width * 0.8, 0, Math.PI * 2)
        ctx.fill()
      }
      // Assombrissement jusqu'au noir
      const { blackoutAt } = jumpscareTimes(jumpscare)
      const fadeFrom = crackAt + (blackoutAt - crackAt) * 0.55
      if (getPhaseElapsed() >= fadeFrom) {
        ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, (getPhaseElapsed() - fadeFrom) / (blackoutAt - fadeFrom))})`
        ctx.fillRect(0, 0, w, h)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  return <canvas ref={canvasRef} className="drown-overlay" />
}

function newBubble(w: number, h: number, u: number, burst: boolean): Bubble {
  return {
    x: w * (burst ? 0.3 + Math.random() * 0.4 : Math.random()),
    y: h * (burst ? 0.6 + Math.random() * 0.5 : 1.02),
    r: 3 + Math.random() * (burst ? 14 : 8),
    speed: h * (0.35 + Math.random() * 0.5),
    wobble: 4 + Math.random() * 6,
    born: u,
  }
}

// Fissure en toile d'araignée : des rayons brisés depuis le point
// d'impact, reliés par des anneaux irréguliers, quelques éclats autour du
// centre, et des gouttes d'eau collées à la vitre
function drawCrack(w: number, h: number, impact: { x: number; y: number }, waterDrops: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  const reach = Math.hypot(w, h)
  const rays: { x: number; y: number }[][] = []
  const count = 11 + Math.floor(Math.random() * 4)
  for (let i = 0; i < count; i++) {
    let angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4
    const length = reach * (0.35 + Math.random() * 0.55)
    const points = [{ ...impact }]
    let x = impact.x
    let y = impact.y
    let travelled = 0
    while (travelled < length) {
      const stepLength = 25 + Math.random() * 55
      angle += (Math.random() - 0.5) * 0.35
      x += Math.cos(angle) * stepLength
      y += Math.sin(angle) * stepLength
      travelled += stepLength
      points.push({ x, y })
    }
    rays.push(points)
  }

  const stroke = (points: { x: number; y: number }[], width: number, alpha: number) => {
    // Trait sombre décalé (épaisseur du verre) puis trait clair
    for (const [color, offset, a] of [
      ['0, 0, 0', 1.2, alpha * 0.6],
      ['235, 245, 245', 0, alpha],
    ] as const) {
      c.strokeStyle = `rgba(${color}, ${a})`
      c.lineWidth = width
      c.beginPath()
      c.moveTo(points[0].x + offset, points[0].y + offset)
      for (const p of points.slice(1)) c.lineTo(p.x + offset, p.y + offset)
      c.stroke()
    }
  }

  c.lineJoin = 'round'
  // Rayons, et quelques branches
  for (const ray of rays) {
    stroke(ray, 1.6, 0.85)
    for (let k = 2; k < ray.length - 1; k += 2 + Math.floor(Math.random() * 2)) {
      if (Math.random() < 0.5) continue
      const from = ray[k]
      let angle = Math.atan2(from.y - impact.y, from.x - impact.x) + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5)
      const branch = [{ ...from }]
      let x = from.x
      let y = from.y
      for (let s = 0; s < 3; s++) {
        angle += (Math.random() - 0.5) * 0.4
        x += Math.cos(angle) * (20 + Math.random() * 40)
        y += Math.sin(angle) * (20 + Math.random() * 40)
        branch.push({ x, y })
      }
      stroke(branch, 1, 0.6)
    }
  }
  // Anneaux : relient les rayons voisins à quelques distances du centre
  for (const radius of [30, 75, 140, 230]) {
    for (let i = 0; i < rays.length; i++) {
      if (Math.random() < 0.3) continue
      const a = pointAt(rays[i], impact, radius * (0.85 + Math.random() * 0.3))
      const b = pointAt(rays[(i + 1) % rays.length], impact, radius * (0.85 + Math.random() * 0.3))
      if (a && b) stroke([a, { x: (a.x + b.x) / 2 + (Math.random() - 0.5) * 8, y: (a.y + b.y) / 2 + (Math.random() - 0.5) * 8 }, b], 1.1, 0.7)
    }
  }
  // Éclats autour de l'impact
  for (let i = 0; i < 9; i++) {
    const angle = Math.random() * Math.PI * 2
    const r = 8 + Math.random() * 35
    c.fillStyle = `rgba(255, 255, 255, ${0.1 + Math.random() * 0.15})`
    c.beginPath()
    c.moveTo(impact.x, impact.y)
    c.lineTo(impact.x + Math.cos(angle) * r, impact.y + Math.sin(angle) * r)
    c.lineTo(impact.x + Math.cos(angle + 0.35) * r * 0.8, impact.y + Math.sin(angle + 0.35) * r * 0.8)
    c.fill()
  }
  // Gouttes d'eau collées à la vitre
  for (let i = 0; i < (waterDrops ? 70 : 0); i++) {
    const x = Math.random() * w
    const y = Math.random() * h
    const r = 2 + Math.random() * 7
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r)
    g.addColorStop(0, 'rgba(255, 255, 255, 0.35)')
    g.addColorStop(0.6, 'rgba(160, 200, 205, 0.12)')
    g.addColorStop(1, 'rgba(0, 20, 25, 0.35)')
    c.fillStyle = g
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  return canvas
}

// Point d'un rayon à une distance donnée de l'impact
function pointAt(ray: { x: number; y: number }[], impact: { x: number; y: number }, distance: number) {
  for (let i = 1; i < ray.length; i++) {
    const d = Math.hypot(ray[i].x - impact.x, ray[i].y - impact.y)
    if (d >= distance) {
      const prev = ray[i - 1]
      const d0 = Math.hypot(prev.x - impact.x, prev.y - impact.y)
      const k = d > d0 ? (distance - d0) / (d - d0) : 0
      return { x: prev.x + (ray[i].x - prev.x) * k, y: prev.y + (ray[i].y - prev.y) * k }
    }
  }
  return null
}

// Giclées de sang : une grosse tache près de l'impact, des éclaboussures
// projetées autour (gouttes et traînées), quelques taches au bord de l'écran
function drawBlood(w: number, h: number, impact: { x: number; y: number }) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  const splat = (x: number, y: number, size: number) => {
    const g = c.createRadialGradient(x, y, size * 0.1, x, y, size)
    g.addColorStop(0, 'rgba(70, 0, 2, 0.95)')
    g.addColorStop(0.7, 'rgba(120, 4, 8, 0.9)')
    g.addColorStop(1, 'rgba(120, 4, 8, 0)')
    c.fillStyle = g
    c.beginPath()
    // Bord irrégulier
    const lobes = 14
    for (let i = 0; i <= lobes; i++) {
      const angle = (i / lobes) * Math.PI * 2
      const r = size * (0.75 + Math.random() * 0.35)
      const px = x + Math.cos(angle) * r
      const py = y + Math.sin(angle) * r
      if (i === 0) c.moveTo(px, py)
      else c.lineTo(px, py)
    }
    c.fill()
    // Projections autour
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2
      const distance = size * (1 + Math.random() * 1.8)
      const r = size * (0.04 + Math.random() * 0.12)
      c.fillStyle = 'rgba(105, 2, 6, 0.9)'
      c.beginPath()
      c.arc(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, r, 0, Math.PI * 2)
      c.fill()
      // Traînée vers le centre
      if (Math.random() < 0.5) {
        c.strokeStyle = 'rgba(105, 2, 6, 0.75)'
        c.lineWidth = r * 0.9
        c.lineCap = 'round'
        c.beginPath()
        c.moveTo(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance)
        c.lineTo(x + Math.cos(angle) * size * 0.8, y + Math.sin(angle) * size * 0.8)
        c.stroke()
      }
    }
  }
  const unit = Math.min(w, h)
  splat(impact.x + (Math.random() - 0.5) * 60, impact.y + (Math.random() - 0.5) * 60, unit * 0.12)
  splat(impact.x + unit * (0.15 + Math.random() * 0.15), impact.y - unit * 0.1, unit * 0.05)
  splat(impact.x - unit * (0.2 + Math.random() * 0.1), impact.y + unit * 0.12, unit * 0.06)
  splat(w * 0.06, h * (0.2 + Math.random() * 0.5), unit * 0.07)
  splat(w * 0.95, h * (0.1 + Math.random() * 0.4), unit * 0.05)
  return canvas
}

// Coulures sous les taches
function makeDrips(w: number, h: number, impact: { x: number; y: number }): Drip[] {
  const unit = Math.min(w, h)
  return Array.from({ length: 9 }, () => ({
    x: impact.x + (Math.random() - 0.5) * unit * 0.25,
    y: impact.y + unit * (0.02 + Math.random() * 0.08),
    width: 2 + Math.random() * 4,
    speed: unit * (0.1 + Math.random() * 0.25),
    max: h * (0.15 + Math.random() * 0.4),
  }))
}
