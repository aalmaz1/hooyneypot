import { access } from 'node:fs/promises';
import { build } from 'esbuild';
for (const file of ['public/index.html', 'public/app.js', 'public/i18n.js', 'public/style.css', 'public/_routes.json']) await access(file);
await build({
  entryPoints: ['public/app.js'],
  outfile: 'public/app.bundle.js',
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  charset: 'utf8'
});
console.log('Browser bundle ready. Pages Functions are bundled by Wrangler at deploy time.');
