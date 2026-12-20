import { preview } from 'vite'
// Serve the real static output under a repository path, as on GitHub Pages.
await preview({
  configFile: false,
  base: '/my-repository/',
  preview: { host: '127.0.0.1', port: 4182, strictPort: true },
})
