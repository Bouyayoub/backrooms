import { useEffect, useRef } from 'react'
import { MAZE_CELL, MAZE_COLS, MAZE_ENTRANCE_COL, MAZE_ORIGIN, MAZE_ROWS, MAZE_WALL } from '../scene/zoneConfig'
import { mazeWallBoxes } from '../gameplay/mazeConfig'
import { getMazePipes } from '../gameplay/mazePipes'
import { getBatterySpots } from '../gameplay/mazeBatteries'
import { getDecoySpots } from '../gameplay/mazeDecoys'
import { getLayout } from '../objects/objectLayout'
import { objectsOf } from '../objects/objectCatalog'
import { useMaze, useMazeMapShown } from '../gameplay/mazeState'
import { playerPosition } from '../player/playerState'
import { getLookState } from '../input/lookInput'

// OUTIL DE DÉVELOPPEMENT : plan du labyrinthe du -2 vu de dessus (touche B
// au hub), pour vérifier qu'il couvre tout le rectangle. Le Nord (+Z) est
// en haut, l'entrée en bas. Le joueur est le point rouge, avec son regard ;
// les passages accroupis (tuyaux en travers) sont en orange, les fuites
// de vapeur en bleu, les objets en blanc (leurres en gris), les points de piles en jaune, le nounours piégé en rose
// (console : __goToTeddy() pour se placer devant lui).

const PIXELS_PER_METER = 9
const MARGIN = 10

export function MazeMap() {
  const shown = useMazeMapShown()
  const maze = useMaze()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const width = MAZE_COLS * MAZE_CELL * PIXELS_PER_METER + 2 * MARGIN
  const height = MAZE_ROWS * MAZE_CELL * PIXELS_PER_METER + 2 * MARGIN

  useEffect(() => {
    if (!shown) return
    const boxes = mazeWallBoxes(maze)
    // Monde → plan (Z vers le haut)
    const px = (x: number) => MARGIN + (x - MAZE_ORIGIN.x) * PIXELS_PER_METER
    const pz = (z: number) => height - MARGIN - (z - MAZE_ORIGIN.z) * PIXELS_PER_METER
    let frame = 0
    const draw = () => {
      const ctx = canvasRef.current?.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#1b1a18'
        ctx.fillRect(0, 0, width, height)
        ctx.fillStyle = '#9b958a'
        for (const b of boxes) ctx.fillRect(px(b.minX), pz(b.maxZ), (b.maxX - b.minX) * PIXELS_PER_METER, (b.maxZ - b.minZ) * PIXELS_PER_METER)
        // Passages accroupis (tuyaux en travers)
        ctx.fillStyle = '#c9783a'
        for (const { box: b } of getMazePipes(maze).crouch) ctx.fillRect(px(b.minX), pz(b.maxZ), (b.maxX - b.minX) * PIXELS_PER_METER, (b.maxZ - b.minZ) * PIXELS_PER_METER)
        // Fuites de vapeur
        ctx.fillStyle = '#6fb7ff'
        for (const { at } of getMazePipes(maze).leaks) {
          ctx.beginPath()
          ctx.arc(px(at[0]), pz(at[2]), 3.5, 0, Math.PI * 2)
          ctx.fill()
        }
        // Points de piles
        ctx.fillStyle = '#f2c94c'
        for (const spot of getBatterySpots(maze)) ctx.fillRect(px(spot.x) - 4, pz(spot.z) - 4, 8, 8)
        // Objets : à photographier en blanc, leurres en gris
        for (const object of objectsOf(-2)) {
          const spot = getLayout().get(object.id)
          if (!spot) continue
          ctx.fillStyle = object.objective ? '#ffffff' : '#5e5e5e'
          ctx.fillRect(px(spot.x) - 3, pz(spot.z) - 3, 6, 6)
        }
        // Leurres (nounours piégé)
        ctx.fillStyle = '#e255c8'
        for (const spot of getDecoySpots(maze)) {
          ctx.beginPath()
          ctx.arc(px(spot.x), pz(spot.z), 4.5, 0, Math.PI * 2)
          ctx.fill()
        }
        // Entrée
        ctx.fillStyle = '#4caf50'
        const entranceX = MAZE_ORIGIN.x + (MAZE_ENTRANCE_COL + 0.5) * MAZE_CELL
        ctx.fillRect(px(entranceX) - 6, pz(MAZE_ORIGIN.z) - 2, 12, MAZE_WALL * PIXELS_PER_METER)
        // Joueur
        const { yaw } = getLookState()
        const x = px(playerPosition.x)
        const y = pz(playerPosition.z)
        ctx.strokeStyle = '#ff5a4a'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - Math.sin(yaw) * 12, y + Math.cos(yaw) * 12)
        ctx.stroke()
        ctx.fillStyle = '#ff5a4a'
        ctx.beginPath()
        ctx.arc(x, y, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [shown, maze, width, height])

  if (!shown) return null
  return (
    <div
      style={{
        position: 'fixed',
        top: 16,
        right: 16,
        zIndex: 6,
        padding: 6,
        background: 'rgba(10, 8, 3, 0.75)',
        border: '1px solid rgba(232, 223, 168, 0.35)',
        color: '#e8dfa8',
        font: '11px ui-monospace, Consolas, monospace',
        pointerEvents: 'none',
      }}
    >
      <div style={{ marginBottom: 4 }}>Labyrinthe : graine {maze.seed}</div>
      <canvas ref={canvasRef} width={width} height={height} style={{ display: 'block' }} />
    </div>
  )
}
