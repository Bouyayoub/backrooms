// Sortie (2026-12) : sur PC, la souris lance une nouvelle partie ; puis
// (coupe au montage) devant la cabine téléphonique, « Appeler du renfort »
// affiche le code de la partie. Serveur coop local (?server=local).
export default {
  path: '/?server=local',
  // Format de l'écran du moniteur vintage du montage (1,42)
  width: 1020,
  height: 720,
  scale: 1.5,
  // En vraie partie la souris est capturée (pas de rappel « Cliquez pour
  // regarder ») ; commandes tactiles masquées sur la vue PC
  css: '.lock-hint, .joystick-base, .action-buttons, .pause-button { display: none !important; }',
  async run(ui) {
    await ui.wait(0.5)
    await ui.move('text=Nouvelle partie', 1.2, [-60, 4])
    await ui.wait(0.3)
    await ui.click()
    // En partie, la souris est capturée : pas de curseur
    await ui.wait(0.2)
    await ui.eval('window.__hideCursor(true)')
    await ui.wait(1.8)
    // Coupe : devant la cabine, tourné vers elle
    ui.mark('cabine')
    await ui.eval(`(async () => {
      const { EXISTING_ZONE_OFFSET_Z } = await import('/src/scene/dimensions.ts')
      window.__probe.teleport(2.8, 5.4 + EXISTING_ZONE_OFFSET_Z)
      window.__probe.setYaw(-0.15, -0.1)
    })()`)
    await ui.wait(0.8)
    await ui.key('KeyE', 'e', 0.1)
    await ui.wait(0.3)
    await ui.eval('window.__hideCursor(false)')
    await ui.wait(0.2)
    await ui.move('text=Appeler du renfort', 0.9, [-40, 3])
    await ui.wait(0.2)
    await ui.click()
    await ui.wait(0.3)
    ui.mark('code', await ui.eval("document.querySelector('.phone-code strong')?.textContent ?? null"))
    await ui.wait(1.7)
  },
}
