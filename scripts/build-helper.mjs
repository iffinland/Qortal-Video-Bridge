// Bundles the helper into one file that runs with a plain Node binary.
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const outfile = process.argv[2] || 'release/build/qvb-helper.mjs';

await build({
  entryPoints: ['server/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile,
  legalComments: 'external',
  define: { 'process.env.QVB_VERSION': JSON.stringify(version) },
  // Express and its parts are CommonJS and call require() for Node modules.
  banner: {
    js: "import { createRequire as qvbCreateRequire } from 'node:module'; const require = qvbCreateRequire(import.meta.url);",
  },
  logLevel: 'info',
});
