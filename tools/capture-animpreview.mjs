// OUTIL (hors jeu) : capture la planche d'aperçu d'une animation
// (src/debug/AnimationPreview.tsx) en PNG, avec le Chrome installé sur la
// machine, sans affichage et sans dépendance en plus : Chrome est piloté par
// son protocole de débogage (DevTools), via le WebSocket intégré à Node.
// On attend que la page signale avoir rendu sa planche (__previewReady).
//
// Le serveur de développement doit tourner. Depuis la racine du projet :
//   node tools/capture-animpreview.mjs ledge sortie.png [http://localhost:5173]
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

const [, , scenario = 'ledge', output = 'animpreview.png', base = 'http://localhost:5173'] = process.argv
const browser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p))
if (!browser) throw new Error('Chrome ou Edge introuvable')

const PORT = 9333
const WIDTH = 1800
const HEIGHT = 900
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'animpreview-'))
const chrome = spawn(browser, [
  '--headless=new',
  // WebGL sans carte graphique (rendu logiciel)
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  `--window-size=${WIDTH},${HEIGHT}`,
  'about:blank',
])
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

try {
  // Attendre que Chrome écoute, puis prendre l'onglet ouvert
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

  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${base}/?animpreview=${scenario}` })

  // Attendre la planche (jusqu'à 90 s : rendu logiciel lent)
  let ready = false
  for (let i = 0; i < 180 && !ready; i++) {
    await sleep(500)
    const result = await send('Runtime.evaluate', { expression: 'window.__previewReady === true', returnByValue: true })
    ready = result.result?.result?.value === true
  }
  if (!ready) console.warn('Attention : la page n’a pas signalé être prête, capture quand même')
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.resolve(output), Buffer.from(shot.result.data, 'base64'))
  console.log('Capture :', path.resolve(output))
  // Relevé de trajectoire d'os (paramètre &trace=...), s'il y en a un
  const data = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__previewData ?? null)', returnByValue: true })
  const json = data.result?.result?.value
  if (json && json !== 'null') {
    const file = path.resolve(output.replace(/\.png$/, '') + '.json')
    fs.writeFileSync(file, json)
    console.log('Relevé :', file)
  }
  ws.close()
} finally {
  chrome.kill()
  // Profil temporaire : Chrome peut le garder verrouillé un instant
  await sleep(1500)
  try {
    fs.rmSync(profile, { recursive: true, force: true })
  } catch {
    // laissé au nettoyage du dossier temporaire
  }
}
