import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

export default defineConfig({
  base: './',
  plugins: [
    viteStaticCopy({
      targets: ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map((directory) => ({
        src: `node_modules/pdfjs-dist/${directory}`,
        dest: 'pdfjs',
        rename: { stripBase: 2 },
      })),
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'pdf-renderer', test: /[\\/]pdfjs-dist[\\/]/ },
            { name: 'pdf-writer', test: /[\\/](?:pdf-lib|@pdf-lib|pako)[\\/]/ },
          ],
        },
      },
    },
  },
});
