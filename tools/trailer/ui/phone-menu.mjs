// Sortie (2026-12) : sur téléphone (paysage, tactile), le doigt rejoint la
// partie du PC avec son code, puis pousse le joystick : B avance vers la
// porte au scotch bleu. Un hôte factice (Node) occupe la partie pour que
// l'entrée se fasse vraiment. Code : variable d'environnement CODE (celui
// affiché par la capture PC, voir pc-menu.mjs).
import WebSocket from 'ws'

const CODE = process.env.CODE ?? 'N7HY6'
let host = null

export default {
  mobile: true,
  // Format de l'écran du téléphone du décor (16:9)
  width: 800,
  height: 450,
  path: '/?server=local',
  async run(ui) {
    // Le temps de voir le menu avant chaque toucher
    await ui.wait(1.5)
    await ui.tap('text=Rejoindre une partie', 0.15)
    // L'hôte est déjà là quand le code est envoyé
    host = new WebSocket(`ws://localhost:1999/room/${CODE}`, { origin: 'http://localhost:5199' })
    await ui.wait(0.7)
    await ui.type(CODE, 0.14)
    await ui.wait(0.9)
    await ui.tap('button[type=submit]', 0.15)
    ui.mark('entree')
    await ui.wait(2.2)
    // En partie : le pouce gauche pousse le joystick tout droit, vers la
    // porte au scotch bleu au fond de la salle
    ui.mark('joystick')
    await ui.drag(1, '.joystick-base', [2, -42], 0.35)
    await ui.wait(2.6)
    await ui.lift(1)
    await ui.wait(0.4)
    host.close()
  },
}
