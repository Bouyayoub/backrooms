import { useEffect, useRef, useState } from 'react'
import { LoadingScreen } from '../loading/LoadingScreen'
import type { LoadingSnapshot } from '../loading/loadingState'
import './TrailerOverlay.css'

// Surimpression du trailer : fondu au noir, flash blanc, textes. Mise à jour
// à chaque image par TrailerRig via setTrailerOverlay, directement sur le
// DOM (pas de re-render React 30 fois par seconde).

export type OverlayFrame = {
  black: number // 0 à 1
  flash: number // 0 à 1
  caption: string // texte en bas de l'écran
  captionOpacity: number
  card: { overline?: string; title: string; lines?: string[] } | null // carton plein écran
  cardOpacity: number
}

type Elements = {
  black: HTMLDivElement
  flash: HTMLDivElement
  caption: HTMLDivElement
  card: HTMLDivElement
  cardOverline: HTMLParagraphElement
  cardTitle: HTMLHeadingElement
  cardLines: HTMLDivElement
}

// Copie de l'écran de chargement, rejouée en ouverture du trailer : état
// imposé (avancement, phase) et opacité, ou null quand elle est masquée.
// Le vrai écran de chargement, lui, reste caché (voir TrailerOverlay.css).
export type TrailerLoading = { snapshot: LoadingSnapshot; opacity: number } | null

let setLoading: ((value: TrailerLoading) => void) | null = null
let lastLoadingKey = 'null'

export function setTrailerLoading(value: TrailerLoading) {
  const key = JSON.stringify(value)
  if (key === lastLoadingKey) return
  lastLoadingKey = key
  setLoading?.(value)
}

let elements: Elements | null = null
let lastCaption = ''
let lastCardKey = ''

export function setTrailerOverlay(frame: OverlayFrame) {
  if (!elements) return
  elements.black.style.opacity = String(frame.black)
  elements.flash.style.opacity = String(frame.flash)

  if (frame.caption !== lastCaption) {
    elements.caption.textContent = frame.caption
    lastCaption = frame.caption
  }
  elements.caption.style.opacity = String(frame.captionOpacity)

  const cardKey = frame.card ? JSON.stringify(frame.card) : ''
  if (cardKey !== lastCardKey) {
    elements.cardOverline.textContent = frame.card?.overline ?? ''
    elements.cardTitle.textContent = frame.card?.title ?? ''
    elements.cardLines.replaceChildren(
      ...(frame.card?.lines ?? []).map((line) => {
        const p = document.createElement('p')
        p.textContent = line
        return p
      }),
    )
    lastCardKey = cardKey
  }
  elements.card.style.opacity = String(frame.cardOpacity)
}

export function TrailerOverlay() {
  const blackRef = useRef<HTMLDivElement>(null)
  const flashRef = useRef<HTMLDivElement>(null)
  const captionRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const overlineRef = useRef<HTMLParagraphElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const linesRef = useRef<HTMLDivElement>(null)
  const [loading, setLoadingState] = useState<TrailerLoading>(null)

  useEffect(() => {
    setLoading = setLoadingState
    return () => {
      setLoading = null
    }
  }, [])

  useEffect(() => {
    elements = {
      black: blackRef.current!,
      flash: flashRef.current!,
      caption: captionRef.current!,
      card: cardRef.current!,
      cardOverline: overlineRef.current!,
      cardTitle: titleRef.current!,
      cardLines: linesRef.current!,
    }
    return () => {
      elements = null
    }
  }, [])

  return (
    <div className="trailer-overlay">
      <div className="trailer-vignette" />
      <div ref={flashRef} className="trailer-flash" />
      {/* Noir à 100 % avant le premier shot : rien ne doit se voir pendant
          la mise en place */}
      <div ref={blackRef} className="trailer-black" style={{ opacity: 1 }} />
      <div ref={captionRef} className="trailer-caption" />
      <div ref={cardRef} className="trailer-card">
        <p ref={overlineRef} className="trailer-card__overline" />
        <h1 ref={titleRef} className="trailer-card__title" />
        <div ref={linesRef} className="trailer-card__lines" />
      </div>
      {loading && (
        <div className="trailer-loading" style={{ opacity: loading.opacity }}>
          <LoadingScreen snapshot={loading.snapshot} />
        </div>
      )}
    </div>
  )
}
