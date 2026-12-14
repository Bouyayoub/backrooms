import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Build itch.io (npm run build:itch) : le jeu y est servi depuis un
  // sous-dossier, donc chemins relatifs ('./') et dossier de sortie à part
  // pour ne pas écraser celui de Vercel (voir src/loading/publicUrl.ts)
  base: mode === 'itch' ? './' : '/',
  build: { outDir: mode === 'itch' ? 'dist-itch' : 'dist' },
}))
