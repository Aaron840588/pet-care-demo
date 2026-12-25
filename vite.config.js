import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Lists every built /assets/ file inside sw.js, so the service worker can save
// all screens for offline use at install and drop files from older builds.
function swAssetList() {
  let outDir = 'dist'
  let assets = []
  return {
    name: 'sw-asset-list',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    generateBundle(_, bundle) {
      assets = Object.keys(bundle)
        .filter(name => name.startsWith('assets/'))
        // Cyrillic, Greek and Vietnamese font files are only fetched if such
        // text ever appears, so don't spend mobile data saving them up front.
        .filter(name => !/-(cyrillic|cyrillic-ext|greek|greek-ext|vietnamese)-[\w-]+\.woff2$/.test(name))
        .map(name => '/' + name).sort()
    },
    writeBundle() {
      const file = join(outDir, 'sw.js')
      if (!existsSync(file)) return
      const source = readFileSync(file, 'utf8')
      const marker = '[/*__BUILD_ASSETS__*/]'
      if (!source.includes(marker)) throw new Error('sw.js is missing the asset list marker')
      writeFileSync(file, source.replace(marker, JSON.stringify(assets)))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), swAssetList()],
  build: {
    // The Firestore database engine is one ~520 kB library (~150 kB gzipped)
    // that cannot be split further. It loads after sign-in, in parallel.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Libraries go in their own files. They rarely change, so after an app
        // update a phone keeps them cached and only downloads the app's own
        // (small) code again instead of ~250 kB of React + Firebase.
        codeSplitting: {
          groups: [
            // Sign-in and the shared Firebase core: needed at launch.
            // Highest priority so the core lands here, not in the database file.
            {
              name: 'vendor-firebase',
              test: /[\\/]node_modules[\\/](@firebase[\\/](app|auth|component|logger|util)|firebase[\\/](app|auth)|idb)[\\/]/,
              priority: 30,
            },
            // Database engine: only needed once signed in, loads with the workspace.
            {
              name: 'vendor-firestore',
              test: /[\\/]node_modules[\\/](@firebase[\\/](firestore|webchannel-wrapper)|firebase[\\/]firestore|re2js)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
})
