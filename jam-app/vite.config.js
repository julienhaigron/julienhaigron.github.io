import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import vuetify from 'vite-plugin-vuetify'

export default defineConfig({
  // Le site est publié dans https://julienhaigron.github.io/jam/
  base: '/jam/',
  plugins: [vue(), vuetify({ autoImport: true })],
  build: { outDir: '../jam', emptyOutDir: true },
  server: {
    // 127.0.0.1 et pas localhost : c'est l'adresse acceptée par Spotify pour le retour de connexion.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/worker/**', '**/.wrangler/**'] },
  },
})
