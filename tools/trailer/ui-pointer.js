// OUTIL (hors jeu) : injecté par capture-ui.mjs. Une capture d'écran ne
// montre ni la souris ni le doigt : on les dessine dans la page.
// - Souris : le vrai curseur du jeu (public/cursors), version « néon » au
//   survol de ce qui est cliquable, caché quand le jeu capture la souris.
// - Doigt : un rond clair à chaque point de contact (écran tactile),
//   placé par capture-ui.mjs (window.__finger).
;(() => {
  let cursor = null
  let fingers = new Map()

  const ensureCursor = () => {
    if (cursor || !document.body) return cursor
    cursor = document.createElement('img')
    cursor.src = '/cursors/arrow.svg'
    Object.assign(cursor.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '32px',
      height: '32px',
      margin: '-2px 0 0 -3px', // le point actif (3, 2) sur la position de la souris
      pointerEvents: 'none',
      zIndex: '2147483647',
      display: 'none',
    })
    document.body.appendChild(cursor)
    return cursor
  }

  window.addEventListener(
    'mousemove',
    (e) => {
      // Téléphone : les touchers simulent aussi une souris, pas de curseur
      if (window.__uiMobile) return
      const c = ensureCursor()
      if (!c) return
      c.style.display = document.pointerLockElement ? 'none' : 'block'
      c.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
      const style = e.target instanceof Element ? getComputedStyle(e.target).cursor : ''
      const want = style.includes('pointer.svg') ? '/cursors/pointer.svg' : '/cursors/arrow.svg'
      if (!c.src.endsWith(want)) c.src = want
    },
    true,
  )
  document.addEventListener('pointerlockchange', () => {
    if (cursor && document.pointerLockElement) cursor.style.display = 'none'
  })
  window.__hideCursor = (hidden) => {
    const c = ensureCursor()
    if (c) c.style.visibility = hidden ? 'hidden' : 'visible'
  }

  const finger = (id) => {
    let el = fingers.get(id)
    if (!el) {
      el = document.createElement('div')
      Object.assign(el.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        width: '46px',
        height: '46px',
        margin: '-23px 0 0 -23px',
        borderRadius: '50%',
        background: 'rgba(255, 250, 225, 0.38)',
        border: '2px solid rgba(255, 250, 225, 0.75)',
        boxShadow: '0 0 12px rgba(0, 0, 0, 0.45)',
        pointerEvents: 'none',
        zIndex: '2147483647',
      })
      document.body.appendChild(el)
      fingers.set(id, el)
    }
    return el
  }
  // Le doigt est placé par l'outil lui-même (il connaît la position
  // exacte ; les coordonnées des événements tactiles simulés ne sont pas
  // fiables pendant un glissé)
  window.__finger = (id, x, y) => {
    finger(id).style.transform = `translate(${x}px, ${y}px)`
  }
  window.__fingerUp = (id) => {
    fingers.get(id)?.remove()
    fingers.delete(id)
  }
})()
