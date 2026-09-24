import { useEffect } from 'react'
import { addAfterEffect, useThree } from '@react-three/fiber'
import { consumePendingCapture } from './photoState'
import { addPhoto } from './photoStore'
import { FRAME_INSET } from './photoConfig'

const MAX_PHOTO_WIDTH = 1280
const JPEG_QUALITY = 0.85

// Copie la zone du cadre du viseur vers un canvas 2D plus petit, puis
// l'encode en JPEG. Sur mobile le canvas WebGL peut dépasser 2500 px de
// large : réduire à 1280 px garde chaque photo légère en mémoire.
function capturePhoto(source: HTMLCanvasElement) {
  const sx = (source.width * FRAME_INSET.x) / 100
  const sy = (source.height * FRAME_INSET.y) / 100
  const sw = source.width - 2 * sx
  const sh = source.height - 2 * sy

  const scale = Math.min(1, MAX_PHOTO_WIDTH / sw)
  const width = Math.round(sw * scale)
  const height = Math.round(sh * scale)

  const target = document.createElement('canvas')
  target.width = width
  target.height = height
  const context = target.getContext('2d')
  if (!context) return

  // Cette copie doit se faire de façon synchrone, tout de suite après le
  // rendu : le contenu d'un canvas WebGL est effacé une fois affiché.
  context.drawImage(source, sx, sy, sw, sh, 0, 0, width, height)

  // Le canvas 2D, lui, reste intact : l'encodage peut donc être asynchrone.
  target.toBlob(
    (blob) => {
      if (blob) addPhoto({ url: URL.createObjectURL(blob), width, height })
    },
    'image/jpeg',
    JPEG_QUALITY,
  )
}

export function PhotoCapture() {
  const gl = useThree((state) => state.gl)

  useEffect(
    () =>
      addAfterEffect(() => {
        if (consumePendingCapture()) capturePhoto(gl.domElement)
      }),
    [gl],
  )

  return null
}
