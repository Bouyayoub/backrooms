// OUTIL (hors jeu) : injecté par capture-trailer.mjs avant tout script de la
// page. Horloge virtuelle (activée à la demande : window.__virtualize, puis
// window.__advance(ms) fait avancer le temps d'une image), Math.random à
// graine fixe (même partie à chaque capture), et journal audio : chaque
// lecture / pause / changement de volume d'un son, avec son instant, relu
// par mix-trailer.mjs pour refaire la bande-son.
// Pendant window.__trailerMute (voir muted() dans src/trailer/shots.ts),
// rien n'est noté : ces sons ne seront pas dans la bande-son.
(() => {
  const nativeNow = performance.now.bind(performance)
  const nativeRaf = window.requestAnimationFrame.bind(window)
  const nativeCaf = window.cancelAnimationFrame.bind(window)
  const nST = window.setTimeout.bind(window)
  const nCT = window.clearTimeout.bind(window)
  const nSI = window.setInterval.bind(window)
  const nCI = window.clearInterval.bind(window)

  let virtual = false
  let vNow = 0
  let rafQ = new Map()
  let rafId = 1e7
  const timers = new Map()
  let timerId = 1e7

  performance.now = () => (virtual ? vNow : nativeNow())
  window.requestAnimationFrame = (cb) => {
    if (!virtual) return nativeRaf(cb)
    const id = ++rafId
    rafQ.set(id, cb)
    return id
  }
  window.cancelAnimationFrame = (id) => {
    if (rafQ.has(id)) rafQ.delete(id)
    else nativeCaf(id)
  }
  window.setTimeout = (cb, ms, ...args) => {
    if (!virtual || typeof cb !== 'function') return nST(cb, ms, ...args)
    const id = ++timerId
    timers.set(id, { cb, at: vNow + (ms || 0), args })
    return id
  }
  window.clearTimeout = (id) => {
    if (timers.has(id)) timers.delete(id)
    else nCT(id)
  }
  window.setInterval = (cb, ms, ...args) => {
    if (!virtual || typeof cb !== 'function') return nSI(cb, ms, ...args)
    const id = ++timerId
    timers.set(id, { cb, at: vNow + (ms || 0), args, every: Math.max(1, ms || 0) })
    return id
  }
  window.clearInterval = (id) => {
    if (timers.has(id)) timers.delete(id)
    else nCI(id)
  }

  window.__virtualize = () => {
    vNow = nativeNow()
    virtual = true
  }
  // Animations CSS (fondus, survols des boutons) : elles tournent sur
  // l'horloge réelle du navigateur, trop vite quand une image met 100 ms à
  // se capturer. Avec window.__virtualCss (capture-ui.mjs), chacune est mise
  // en pause et placée à la main sur l'horloge virtuelle, puis terminée
  // (finish(), qui envoie animationend) une fois au bout.
  const syncCssAnimations = () => {
    if (!window.__virtualCss || !document.getAnimations) return
    for (const anim of document.getAnimations()) {
      if (anim.__vDone) continue
      if (anim.__vStart === undefined) {
        anim.__vStart = vNow - (anim.currentTime || 0)
        anim.pause()
      }
      const timing = anim.effect?.getComputedTiming()
      const end = timing?.endTime
      const elapsed = vNow - anim.__vStart
      if (Number.isFinite(end) && elapsed >= end) {
        anim.__vDone = true
        anim.finish()
      } else {
        anim.currentTime = elapsed
      }
    }
  }

  window.__advance = (ms) => {
    vNow += ms
    syncCssAnimations()
    // Timers due
    for (;;) {
      let next = null
      for (const [id, timer] of timers) if (timer.at <= vNow && (!next || timer.at < next[1].at)) next = [id, timer]
      if (!next) break
      const [id, timer] = next
      if (timer.every) timer.at += timer.every
      else timers.delete(id)
      try {
        timer.cb(...timer.args)
      } catch (e) {
        console.error(e)
      }
    }
    const queue = rafQ
    rafQ = new Map()
    for (const cb of queue.values()) {
      try {
        cb(vNow)
      } catch (e) {
        console.error(e)
      }
    }
    syncCssAnimations()
  }

  // Deterministic randomness (light flicker, puzzle layouts, code)
  let seed = 0x5eed1234
  Math.random = () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  // Audio log: every play/pause with its (virtual) time. Sounds are played
  // from blob URLs: remember each blob's size to find the file afterwards.
  window.__blobSizes = {}
  const origCreate = URL.createObjectURL
  URL.createObjectURL = function (obj) {
    const url = origCreate.call(URL, obj)
    if (obj && typeof obj.size === 'number') window.__blobSizes[url] = obj.size
    return url
  }
  window.__audioLog = []
  const origPlay = HTMLMediaElement.prototype.play
  const origPause = HTMLMediaElement.prototype.pause
  HTMLMediaElement.prototype.play = function () {
    if (!window.__trailerMute) {
      window.__audioLog.push({ type: 'play', src: this.src, t: performance.now(), volume: (this.__gain ?? 1) * this.volume, loop: this.loop, offset: this.currentTime })
    }
    return origPlay.call(this)
  }
  // Volume changes while playing (loops whose level follows the game, fades)
  const volumeDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume')
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    get() {
      return volumeDesc.get.call(this)
    },
    set(v) {
      const before = volumeDesc.get.call(this)
      volumeDesc.set.call(this, v)
      if (!this.paused && Math.abs(before - v) > 0.002 && !window.__trailerMute) {
        window.__audioLog.push({ type: 'vol', src: this.src, t: performance.now(), volume: this.__gain != null ? this.__gain * v : v })
      }
    },
  })
  // Panned sounds: element -> gain node; their level is the gain value
  const origMES = AudioContext.prototype.createMediaElementSource
  AudioContext.prototype.createMediaElementSource = function (el) {
    const node = origMES.call(this, el)
    node.__el = el
    return node
  }
  const origConnect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (this.__el && dest instanceof GainNode) {
      dest.gain.__el = this.__el
      this.__el.__gain = dest.gain.value
    }
    return origConnect.call(this, dest, ...rest)
  }
  const paramDesc = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value')
  Object.defineProperty(AudioParam.prototype, 'value', {
    get() {
      return paramDesc.get.call(this)
    },
    set(v) {
      paramDesc.set.call(this, v)
      const el = this.__el
      if (el) {
        const before = el.__gain
        el.__gain = v
        if (!el.paused && Math.abs(before - v) > 0.002 && !window.__trailerMute) {
          window.__audioLog.push({ type: 'vol', src: el.src, t: performance.now(), volume: v * el.volume })
        }
      }
    },
  })
  HTMLMediaElement.prototype.pause = function () {
    if (!this.paused) window.__audioLog.push({ type: 'pause', src: this.src, t: performance.now() })
    return origPause.call(this)
  }
})()
