import { defineConfig } from 'tsdown'

/** Both entries share one `WebError` class, so an error thrown by a provider still matches in the service. */
export default defineConfig({
  entry: { index: 'lib/types/index.js', provider: 'lib/types/provider.js' },
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
  outputOptions: { chunkFileNames: 'shared-[hash].js' },
})
