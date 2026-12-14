// OUTIL (hors jeu) : filme les VRAIS menus du jeu (accueil, cabine
// téléphonique...), image par image, comme capture-trailer.mjs filme le mode
// tournage. Pas de ?trailer ici : c'est la vraie interface, pilotée par une
// souris ou un doigt simulés (protocole DevTools) et dessinés dans l'image
// (ui-pointer.js). Le temps est virtuel (trailer-shim.js), animations CSS
// comprises : la vidéo est fluide même si une capture prend 100 ms.
//
// Serveur de développement sur 5199 (npx vite --port 5199 --strictPort),
// et pour la coop le serveur local (node server/index.js) avec ?server=local.
//
//   node tools/trailer/capture-ui.mjs tools/trailer/ui/pc-menu.mjs --video "C:/.../pc-menu.mp4"
//   node tools/trailer/capture-ui.mjs tools/trailer/ui/pc-menu.mjs --stills 0.5,2 --out dossier
//
// Le script (module) exporte par défaut :
//   { path: '/?server=local', mobile: false, ready: 'expression JS', css: '...',
//     width, height, scale (pixels de l'image = taille × scale),
//     async run(ui) { await ui.move('text=Nouvelle partie', 1.2); await ui.click() ... } }
// Cibles : un sélecteur CSS, 'text=Libellé' (bouton/élément qui contient ce
// texte) ou [x, y]. Mobile : écran d'iPhone en paysage (844×390, ×2),
// tactile, sans souris (les commandes tactiles du jeu s'affichent).
// --keep : garde la vidéo muette et le journal audio (pour le montage).
import { spawn, execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import ffmpegPath from 'ffmpeg-static'

const here = path.dirname(fileURLToPath(import.meta.url))
const [scriptFile, ...rest] = process.argv.slice(2)
const args = Object.fromEntries(
  rest.reduce((acc, arg, i, all) => {
    if (arg.startsWith('--')) acc.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true])
    return acc
  }, []),
)
const script = (await import(pathToFileURL(path.resolve(scriptFile)).href)).default
const FPS = 30
const FRAME_MS = 1000 / FPS
const MOBILE = Boolean(script.mobile)
const WIDTH = script.width ?? (MOBILE ? 844 : 1600)
const HEIGHT = script.height ?? (MOBILE ? 390 : 900)
const SCALE = script.scale ?? (MOBILE ? 2 : 1)
const BASE = args.base || 'http://localhost:5199'
const PORT = 9337
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p))
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-ui-'))
const chrome = spawn(browser, [
  '--headless=new',
  '--hide-scrollbars',
  '--use-angle=d3d11',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
  '--mute-audio',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  `--window-size=${WIDTH},${HEIGHT}`,
  'about:blank',
])

const video = args.video ? path.resolve(String(args.video)) : null
const work = video && {
  silent: video.replace(/\.mp4$/, '.muet.mp4'),
  log: video.replace(/\.mp4$/, '.audio.json'),
  wav: video.replace(/\.mp4$/, '.wav'),
}
const stills = args.stills ? String(args.stills).split(',').map(Number) : null
const outDir = args.out ? path.resolve(String(args.out)) : null
if (outDir) fs.mkdirSync(outDir, { recursive: true })

let done = false
try {
  let pageWs = null
  for (let i = 0; i < 50 && !pageWs; i++) {
    await sleep(200)
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      pageWs = targets.find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? null
    } catch {
      // pas encore prêt
    }
  }
  if (!pageWs) throw new Error('Chrome ne répond pas')
  const ws = new WebSocket(pageWs)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })
  let nextId = 1
  const pending = new Map()
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data)
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m)
      pending.delete(m.id)
    } else if (m.method === 'Runtime.exceptionThrown') {
      console.log('[erreur page]', m.params.exceptionDetails?.exception?.description?.slice(0, 300))
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      console.log('[console]', m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300))
    }
  }
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = nextId++
      pending.set(id, resolve)
      ws.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'erreur dans la page')
    return r.result?.result?.value
  }

  await send('Runtime.enable')
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: SCALE,
    mobile: MOBILE,
    ...(MOBILE ? { screenOrientation: { type: 'landscapePrimary', angle: 90 } } : {}),
  })
  if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  // Téléphone : ni survol ni pointeur précis. PC : une vraie souris (Chrome
  // sans affichage se déclare sans souris, le jeu afficherait alors ses
  // commandes tactiles)
  const hover = MOBILE ? 'none' : 'hover'
  const pointer = MOBILE ? 'coarse' : 'fine'
  await send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'hover', value: hover },
      { name: 'any-hover', value: hover },
      { name: 'pointer', value: pointer },
      { name: 'any-pointer', value: pointer },
    ],
  })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(here, 'trailer-shim.js'), 'utf8') })
  if (MOBILE) await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__uiMobile = true' })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(here, 'ui-pointer.js'), 'utf8') })
  await send('Page.navigate', { url: BASE + (script.path ?? '/') })

  const deadline = Date.now() + 240000
  const ready = script.ready ?? "!!document.querySelector('.home__panel .menu-button:not(:disabled)')"
  while (!(await evaluate(ready).catch(() => false))) {
    if (Date.now() > deadline) throw new Error('chargement trop long')
    await sleep(300)
  }
  // Feuille de style propre à la capture (ex. masquer un rappel que la
  // capture de souris refusée fait apparaître)
  if (script.css) await evaluate(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(script.css)}; document.head.appendChild(s) })()`)
  if (script.prepare) await evaluate(script.prepare)
  await sleep(1500)
  await evaluate('window.__virtualCss = true; window.__virtualize()')
  await sleep(500)
  await evaluate(`window.__advance(${FRAME_MS})`)
  await sleep(200)
  await evaluate(`window.__advance(${FRAME_MS})`)
  const t0 = await evaluate('performance.now()')

  let ffmpeg = null
  if (work) {
    ffmpeg = spawn(
      ffmpegPath,
      ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', work.silent],
      { stdio: ['pipe', 'ignore', 'ignore'] },
    )
  }

  // --- Image par image ---------------------------------------------------------------
  let frame = 0
  const shots = []
  const marks = {}
  const record = async () => {
    const time = frame / FPS
    if (ffmpeg) {
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 })
      const buffer = Buffer.from(shot.result.data, 'base64')
      if (!ffmpeg.stdin.write(buffer)) await new Promise((r) => ffmpeg.stdin.once('drain', r))
    } else if (stills && outDir && stills.some((s) => Math.abs(s - time) < 0.5 / FPS)) {
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })
      const file = path.join(outDir, `t${time.toFixed(2).padStart(6, '0')}.jpg`)
      fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'))
      shots.push(file)
      console.log('image', time.toFixed(2))
    }
    frame++
    await evaluate(`window.__advance(${FRAME_MS})`)
    // Laisse React et le navigateur traiter ce qui vient d'arriver
    await sleep(15)
  }
  const frames = async (count) => {
    for (let i = 0; i < count; i++) await record()
  }

  const where = async (target) => {
    if (Array.isArray(target)) return { x: target[0], y: target[1] }
    const finder = target.startsWith('text=')
      ? `[...document.querySelectorAll('button, a, p, span, div, h1, h2, h3')].filter((el) => el.offsetParent !== null && el.textContent.trim().startsWith(${JSON.stringify(target.slice(5))})).pop()`
      : `document.querySelector(${JSON.stringify(target)})`
    const box = await evaluate(`(() => { const el = ${finder}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } })()`)
    if (!box) throw new Error('cible introuvable : ' + target)
    return box
  }
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
  let mouse = { x: WIDTH * 0.8, y: HEIGHT * 0.75 }
  const touches = new Map()

  const ui = {
    get time() {
      return frame / FPS
    },
    // Instant (ou valeur) noté dans le journal, pour le montage
    mark: (name, value) => {
      marks[name] = value ?? frame / FPS
    },
    wait: (seconds) => frames(Math.round(seconds * FPS)),
    eval: evaluate,
    // Souris ------------------------------------------------------------
    place: async (target, offset = [0, 0]) => {
      const p = await where(target)
      mouse = { x: p.x + offset[0], y: p.y + offset[1] }
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mouse.x, y: mouse.y })
    },
    move: async (target, seconds, offset = [0, 0]) => {
      const p = await where(target)
      const from = { ...mouse }
      const to = { x: p.x + offset[0], y: p.y + offset[1] }
      const count = Math.max(1, Math.round(seconds * FPS))
      for (let i = 1; i <= count; i++) {
        const k = ease(i / count)
        // Légère courbe, comme une vraie main
        const bend = Math.sin(k * Math.PI) * 0.06
        mouse = {
          x: from.x + (to.x - from.x) * k - (to.y - from.y) * bend,
          y: from.y + (to.y - from.y) * k + (to.x - from.x) * bend,
        }
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mouse.x, y: mouse.y })
        await record()
      }
    },
    click: async () => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: mouse.x, y: mouse.y, button: 'left', clickCount: 1 })
      await frames(3)
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: mouse.x, y: mouse.y, button: 'left', clickCount: 1 })
      await frames(1)
    },
    // Doigt -------------------------------------------------------------
    tap: async (target, hold = 0.15) => {
      const p = await where(target)
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 9 }] })
      await evaluate(`window.__finger(9, ${p.x}, ${p.y})`)
      await frames(Math.max(1, Math.round(hold * FPS)))
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await evaluate('window.__fingerUp(9)')
      await frames(1)
    },
    // Doigt posé puis glissé (joystick) ; reste posé jusqu'à ui.lift(id)
    drag: async (id, target, offset, seconds) => {
      const p = await where(target)
      const others = () => [...touches.entries()].filter(([k]) => k !== id).map(([k, v]) => ({ ...v, id: k }))
      if (!touches.has(id)) {
        touches.set(id, { x: p.x, y: p.y })
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [...others(), { x: p.x, y: p.y, id }] })
        await evaluate(`window.__finger(${id}, ${p.x}, ${p.y})`)
      }
      const from = { ...touches.get(id) }
      const to = { x: p.x + offset[0], y: p.y + offset[1] }
      const count = Math.max(1, Math.round(seconds * FPS))
      for (let i = 1; i <= count; i++) {
        const k = ease(i / count)
        const point = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }
        touches.set(id, point)
        await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [...others(), { ...point, id }] })
        await evaluate(`window.__finger(${id}, ${point.x}, ${point.y})`)
        await record()
      }
    },
    lift: async (id) => {
      touches.delete(id)
      await evaluate(`window.__fingerUp(${id})`)
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [...touches.entries()].map(([k, v]) => ({ ...v, id: k })) })
    },
    // Clavier -----------------------------------------------------------
    type: async (text, perChar = 0.11) => {
      for (const char of text) {
        await send('Input.insertText', { text: char })
        await frames(Math.max(1, Math.round(perChar * FPS)))
      }
    },
    down: (code, key) => send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) }),
    up: (code, key) => send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) }),
    key: async (code, key, seconds = 0.1) => {
      const vk = key.length === 1 ? key.toUpperCase().charCodeAt(0) : { Enter: 13, Escape: 27 }[key]
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: vk })
      await frames(Math.max(1, Math.round(seconds * FPS)))
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk })
    },
  }

  const started = Date.now()
  await script.run(ui)
  console.log(`${frame} images (${(frame / FPS).toFixed(2)} s) en ${((Date.now() - started) / 1000).toFixed(0)} s`, marks)

  if (stills && outDir && shots.length > 1) {
    const columns = Math.min(4, shots.length)
    execFileSync(ffmpegPath, [
      '-v', 'error', '-y',
      ...shots.flatMap((f) => ['-i', f]),
      '-filter_complex',
      `${shots.map((_, i) => `[${i}]scale=480:-2,pad=480:270:0:0[s${i}]`).join(';')};${shots.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${shots.length}:layout=${shots.map((_, i) => `${(i % columns) * 480}_${Math.floor(i / columns) * 270}`).join('|')}:fill=black`,
      '-frames:v', '1', path.join(outDir, 'sheet.jpg'),
    ])
    console.log('planche', path.join(outDir, 'sheet.jpg'))
  }
  if (work) {
    const log = await evaluate('({ audio: window.__audioLog, blobs: window.__blobSizes })')
    fs.writeFileSync(work.log, JSON.stringify({ ...log, t0, from: 0, to: frame / FPS, shots: [], marks }, null, 1))
    ffmpeg.stdin.end()
    await new Promise((r) => ffmpeg.on('close', r))
  }
  ws.close()
  done = true
} finally {
  chrome.kill()
  await sleep(1500)
  try {
    fs.rmSync(profile, { recursive: true, force: true })
  } catch {
    // laissé au nettoyage du dossier temporaire
  }
}

// Aperçu avec le son (le montage final, lui, repart de la vidéo muette et
// du journal : voir montage-sortie.mjs)
if (done && work) {
  execFileSync(process.execPath, [path.join(here, 'mix-trailer.mjs'), work.log, work.wav], { stdio: 'inherit' })
  execFileSync(ffmpegPath, ['-v', 'error', '-y', '-i', work.silent, '-i', work.wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', video])
  fs.rmSync(work.wav, { force: true })
  if (!args.keep) for (const file of [work.silent, work.log]) fs.rmSync(file, { force: true })
  console.log('vidéo :', video)
}
