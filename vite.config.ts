import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// mode "demo" => קובץ HTML יחיד עם נתוני דוגמה (בלי שרת)
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwind(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
}))
