import { compelemCompiler } from '@compelem/compiler'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dts from 'vite-plugin-dts'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default {
  base: './',
  plugins: [
    compelemCompiler({ knownDirectives: ['outlet'] }),
    dts({
      tsconfigPath: path.resolve(dirname, 'tsconfig.build.json'),
      outDir: 'dist',
      insertTypesEntry: true,
    }),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: path.resolve(dirname, 'src/index.ts'),
      name: 'compelem-router',
      formats: ['es', 'umd'],
      fileName: (format) => format === 'es' ? 'index.es.js' : 'index.umd.cjs',
    },
    rollupOptions: {
      external: ['compelem', 'myfx'],
      output: {
        globals: {
          compelem: 'Compelem',
          myfx: 'myfx',
        },
      },
    },
  },
}
