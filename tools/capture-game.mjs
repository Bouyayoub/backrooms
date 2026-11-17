// OUTIL (hors jeu) : joue un scénario dans le vrai jeu, avec le Chrome de
// la machine sans affichage (comme capture-animpreview.mjs), et en garde
// des captures d'écran et l'état du joueur (window.__probe, voir
// src/debug/playerProbe.ts). Sert à vérifier une mécanique sans y jouer.
//
// Le serveur de développement doit tourner. Depuis la racine du projet :
//   node tools/capture-game.mjs scenario.json dossier-de-sortie [http://localhost:5173]
//
// scenario.json : { "start": "anims", "steps": [ ... ] } ; chaque étape
// enchaîne ses actions dans l'ordre où elles sont écrites
//   { "wait": 500 }                 attendre (ms)
//   { "down": "KeyW" } / { "up": "KeyW" }   enfoncer / relâcher une touche
//   { "press": "KeyE" }             appui bref
//   { "yaw": 3.14 }                 orienter le regard
//   { "tp": [x, z] }                se téléporter (repère de la salle si
//                                   "origin": [x0, z0] est donné)
//   { "shot": "nom" }               capture nom.png (+ état dans le journal)
//   { "log": "texte" }              noter l'état du joueur dans le journal
//   { "eval": "expr" }              noter une valeur (await import('/src/...') possible)
//   { "until": "s.scripted === false" }  attendre que la condition sur
//                                   l'état du joueur `s` soit vraie (30 s max)
//   { "frames": 3 }                 attendre que 3 images soient rendues
// Le journal (journal.txt) liste l'état du joueur à chaque étape notée.
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

const [, , scenarioFile, outDir = 'game-capture', base = 'http://localhost:5173'] = process.argv
const scenario = JSON.parse(fs.readFileSync(scenarioFile, 'utf8'))
fs.mkdirSync(outDir, { recursive: true })
const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p))
if (!browser) throw new Error('Chrome ou Edge introuvable')

const PORT = 9334
const WIDTH = Number(process.env.WIDTH ?? 960)
const HEIGHT = Number(process.env.HEIGHT ?? 600)
const KEYS = {
  KeyW: 'w',
  KeyA: 'a',
  KeyS: 's',
  KeyD: 'd',
  KeyE: 'e',
  Space: ' ',
  ShiftLeft: 'Shift',
  Enter: 'Enter',
  Escape: 'Escape',
}
const VIRTUAL_KEYS = { Space: 32, ShiftLeft: 16, Enter: 13, Escape: 27 }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-game-'))
// Carte graphique de la machine (bien plus rapide) ; SOFTWARE=1 pour le
// rendu logiciel (sans carte graphique)
const rendering = process.env.SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu']
const chrome = spawn(browser, [
  '--headless=new',
  ...rendering,
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  `--window-size=${WIDTH},${HEIGHT}`,
  'about:blank',
])
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const journal = []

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
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message)
      pending.delete(message.id)
    }
  }
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = nextId++
      pending.set(id, resolve)
      ws.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) =>
    (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value
  const state = async () => JSON.stringify(await evaluate('JSON.stringify(window.__probe?.state ?? null)'))
  const key = (type, code) =>
    send('Input.dispatchKeyEvent', {
      type,
      code,
      key: KEYS[code] ?? code,
      windowsVirtualKeyCode: VIRTUAL_KEYS[code] ?? (KEYS[code] ?? 'a').toUpperCase().charCodeAt(0),
    })

  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${base}/?start=${scenario.start}${scenario.query ?? ""}` })

  // Chargement complet (rendu logiciel : long), puis une touche pour entrer
  let phase = null
  for (let i = 0; i < 400 && phase !== 'ready'; i++) {
    await sleep(500)
    phase = await evaluate('window.__probe?.state.phase ?? null')
  }
  console.log('chargement :', phase)
  // (Entrée : la touche A ouvrirait l'appareil photo)
  await key('keyDown', 'Enter')
  await key('keyUp', 'Enter')
  await sleep(3000)
  const t0 = Date.now()
  const note = async (label) => {
    const line = `${((Date.now() - t0) / 1000).toFixed(1)}s ${label} ${await state()}`
    journal.push(line)
    console.log(line)
  }
  await note('départ')

  const waitFrames = async (count) => {
    const first = await evaluate('window.__probe.state.frames')
    while ((await evaluate('window.__probe.state.frames')) < first + count) await sleep(20)
  }
  // Les actions d'une étape s'exécutent dans l'ordre où elles sont écrites
  for (const step of scenario.steps) {
    for (const [action, value] of Object.entries(step)) {
      if (action === 'wait') await sleep(value)
      else if (action === 'frames') await waitFrames(value)
      else if (action === 'until') {
        const deadline = Date.now() + 30000
        while (!(await evaluate(`(() => { const s = window.__probe.state; return ${value} })()`)) && Date.now() < deadline) await sleep(50)
        if (Date.now() >= deadline) await note(`DÉLAI DÉPASSÉ : ${value}`)
      } else if (action === 'down') await key('keyDown', value)
      else if (action === 'up') await key('keyUp', value)
      else if (action === 'press') {
        // Tenue quelques images : un appui plus bref peut tomber entre deux
        await key('keyDown', value)
        await waitFrames(3)
        await key('keyUp', value)
      } else if (action === 'yaw') await evaluate(`window.__probe.setYaw(${value})`)
      else if (action === 'tp') {
        const [ox, oz] = scenario.origin ?? [0, 0]
        const x = ox + value[0]
        const z = oz + value[1]
        await evaluate(`window.__probe.teleport(${x}, ${z})`)
        // Appliquée à l'image suivante
        const deadline = Date.now() + 15000
        while (Date.now() < deadline && !(await evaluate(`Math.hypot(window.__probe.state.x - ${x}, window.__probe.state.z - ${z}) < 0.05`))) await sleep(20)
      } else if (action === 'eval') {
        // Expression JS (peut importer un module du jeu : await import('/src/...'))
        const result = await send('Runtime.evaluate', { expression: `(async () => JSON.stringify(${value}))()`, awaitPromise: true, returnByValue: true })
        const line = `eval ${value} = ${result.result?.result?.value ?? JSON.stringify(result.result?.exceptionDetails?.exception?.description)}`
        journal.push(line)
        console.log(line)
      } else if (action === 'log') await note(value)
      else if (action === 'shot') {
        const shot = await send('Page.captureScreenshot', { format: 'png' })
        fs.writeFileSync(path.join(outDir, `${value}.png`), Buffer.from(shot.result.data, 'base64'))
        await note(`capture ${value}`)
      }
    }
  }
  fs.writeFileSync(path.join(outDir, 'journal.txt'), journal.join('\n'))
  ws.close()
} finally {
  chrome.kill()
  await sleep(1500)
  try {
    fs.rmSync(profile, { recursive: true, force: true })
  } catch {
    // laissé au nettoyage du dossier temporaire
  }
}
