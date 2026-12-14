// OUTIL (hors jeu) : tourne le trailer du mode tournage (src/trailer, page
// ?trailer) image par image, avec le Chrome de la machine sans affichage
// piloté par le protocole DevTools (comme tools/capture-game.mjs). Le temps
// du navigateur est virtuel (trailer-shim.js) : chaque image avance
// d'exactement 1/30 s, la vidéo est fluide même si le rendu est lent.
//
// Le serveur de développement doit tourner (de préférence le sien :
//   npx vite --port 5199 --strictPort). Depuis la racine du projet :
//
//   Images fixes, pour régler les plans (+ planche contact sheet.jpg) :
//     node tools/trailer/capture-trailer.mjs --stills 1,5.5,9.2 --out dossier
//   Trailer complet (vidéo muette + journal audio, puis mixage et montage) :
//     node tools/trailer/capture-trailer.mjs --video "C:/.../trailer.mp4"
//
// Options : --url (défaut http://localhost:5199/?trailer), --fps (30),
// --width/--height (1920×1080), --scale (pixels par point), --mobile (écran
// de téléphone tactile, avec &touch dans l'adresse pour voir les commandes),
// --from/--to (s), --keep (garde la vidéo
// muette, le journal et le .wav à côté du .mp4)
//   --eval f.js  : exécute le code de f.js dans la page (await import(
//                  '/src/...') possible) une fois chargée, affiche le résultat
//   --probe f.js : idem à chaque image fixe (état du jeu à cet instant)
//
// Pièges : les instants des images fixes doivent tomber sur une image
// (multiples de 1/30 s) ; un son joué pendant muted() n'est pas dans la
// bande-son.
import { spawn, execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import ffmpegPath from 'ffmpeg-static'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, arg, i, all) => {
    if (arg.startsWith('--')) acc.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true])
    return acc
  }, []),
)
const FPS = Number(args.fps || 30)
// --mobile : écran d'iPhone en paysage (844×390 points, image ×2), tactile
const MOBILE = Boolean(args.mobile)
const WIDTH = Number(args.width || (MOBILE ? 844 : 1920))
const HEIGHT = Number(args.height || (MOBILE ? 390 : 1080))
const SCALE = Number(args.scale || (MOBILE ? 2 : 1))
const URL_ = args.url || 'http://localhost:5199/?trailer'
const PORT = 9336
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p))
if (!browser) throw new Error('Chrome ou Edge introuvable')

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-trailer-'))
const chrome = spawn(browser, [
  '--headless=new',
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

// Fichiers de travail de la vidéo (à côté du .mp4 final)
const video = args.video ? path.resolve(String(args.video)) : null
const work = video && {
  silent: video.replace(/\.mp4$/, '.muet.mp4'),
  log: video.replace(/\.mp4$/, '.audio.json'),
  wav: video.replace(/\.mp4$/, '.wav'),
}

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
  const runFile = (file) => evaluate(`(async () => JSON.stringify(await (async () => { ${fs.readFileSync(file, 'utf8')} })(), null, 1))()`)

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
  // Chrome sans affichage se déclare sans souris : on précise ce qu'on filme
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
  await send('Page.navigate', { url: URL_ })

  // Chargement complet (TrailerRig entre seul dans la partie)
  const deadline = Date.now() + 240000
  while (!(await evaluate('window.__trailerReady === true').catch(() => false))) {
    if (Date.now() > deadline) throw new Error('chargement trop long')
    await sleep(300)
  }

  if (args.eval) {
    console.log(await runFile(args.eval))
  } else {
    await sleep(1500)
    // Horloge virtuelle, puis on laisse la boucle de rendu s'y raccrocher
    // (son rappel natif en attente) avant de lancer le trailer : sinon le
    // trailer démarre en retard d'une seconde environ
    await evaluate('window.__virtualize()')
    await sleep(500)
    await evaluate('window.__advance(1000 / 30)')
    await sleep(200)
    await evaluate('window.__advance(1000 / 30)')
    await evaluate('window.__trailerGo = true')

    const duration = await evaluate('window.__trailerDuration')
    const from = Number(args.from || 0)
    const to = Math.min(Number(args.to || duration), duration)
    const frameMs = 1000 / FPS
    const totalFrames = Math.round(to * FPS)
    console.log(`durée ${duration.toFixed(2)} s, rendu de ${from} à ${to} s`)

    const stills = args.stills ? String(args.stills).split(',').map(Number) : null
    const outDir = args.out ? path.resolve(String(args.out)) : null
    if (stills && outDir) fs.mkdirSync(outDir, { recursive: true })
    let ffmpeg = null
    if (work) {
      ffmpeg = spawn(
        ffmpegPath,
        ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', work.silent],
        { stdio: ['pipe', 'ignore', 'ignore'] },
      )
    }

    const started = Date.now()
    const shots = []
    for (let frame = 0; frame <= totalFrames; frame++) {
      await evaluate(`window.__advance(${frame === 0 ? 0.001 : frameMs})`)
      const time = frame / FPS
      if (time < from) continue
      if (stills) {
        const hit = stills.find((s) => Math.abs(s - time) < frameMs / 2000)
        if (hit !== undefined && outDir) {
          const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 })
          const file = path.join(outDir, `t${hit.toFixed(2).padStart(6, '0')}.jpg`)
          fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'))
          shots.push(file)
          console.log('image', hit)
          if (args.probe) console.log('  sonde', await runFile(args.probe))
        }
        if (time > Math.max(...stills) + 0.01) break
      } else if (ffmpeg) {
        const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 })
        const buffer = Buffer.from(shot.result.data, 'base64')
        if (!ffmpeg.stdin.write(buffer)) await new Promise((r) => ffmpeg.stdin.once('drain', r))
        if (frame % (FPS * 2) === 0) console.log(`image ${frame}/${totalFrames} (${((Date.now() - started) / 1000).toFixed(0)} s)`)
      }
    }

    // Images fixes : planche contact (4 par ligne, dans l'ordre)
    if (stills && outDir && shots.length > 1) {
      const missing = stills.filter((s) => !shots.some((f) => f.endsWith(`t${s.toFixed(2).padStart(6, '0')}.jpg`)))
      if (missing.length) console.log('instants hors image (prendre des multiples de 1/30 s) :', missing.join(', '))
      const columns = Math.min(4, shots.length)
      const rows = Math.ceil(shots.length / columns)
      execFileSync(ffmpegPath, [
        '-v', 'error', '-y',
        ...shots.flatMap((f) => ['-i', f]),
        '-filter_complex',
        `${shots.map((_, i) => `[${i}]scale=480:-1[s${i}]`).join(';')};${shots.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${shots.length}:layout=${shots.map((_, i) => `${(i % columns) * 480}_${Math.floor(i / columns) * 270}`).join('|')}:fill=black`,
        '-frames:v', '1', path.join(outDir, 'sheet.jpg'),
      ])
      console.log('planche', path.join(outDir, 'sheet.jpg'), `(${columns}×${rows})`)
    }

    if (work) {
      const log = await evaluate('({ t0: window.__trailerT0, audio: window.__audioLog, blobs: window.__blobSizes, shots: window.__trailerShots })')
      fs.writeFileSync(work.log, JSON.stringify({ ...log, from, to }, null, 1))
      ffmpeg.stdin.end()
      await new Promise((r) => ffmpeg.on('close', r))
      console.log(`images terminées en ${((Date.now() - started) / 1000).toFixed(0)} s`)
    }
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

// Bande-son, puis montage final (léger grain, AAC, lecture web rapide)
if (done && work) {
  execFileSync(process.execPath, [path.join(here, 'mix-trailer.mjs'), work.log, work.wav], { stdio: 'inherit' })
  execFileSync(ffmpegPath, [
    '-v', 'error', '-y', '-i', work.silent, '-i', work.wav,
    '-vf', 'noise=alls=3:allf=t',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-maxrate', '12M', '-bufsize', '24M', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', video,
  ])
  if (!args.keep) for (const file of Object.values(work)) fs.rmSync(file, { force: true })
  console.log('trailer :', video)
}
