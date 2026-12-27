import { defineConfig } from 'vite'

export default defineConfig(({mode})=>({
  base:mode==='artifact'?'./' : '/',
  server:{allowedHosts:process.env.PREVIEW_HOST?[process.env.PREVIEW_HOST]:[]},
  root: 'web',
  envDir: '..',
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 5000, modulePreload:mode==='artifact'?false:undefined },
}))
