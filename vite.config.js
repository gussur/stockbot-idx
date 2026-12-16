import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev: jalankan `npm run server` (port 3000) dan `npm run dev` bersamaan.
const backend = 'http://localhost:3000'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/levels': backend,
      '/ai': backend,
      '/health': backend,
    },
  },
})
