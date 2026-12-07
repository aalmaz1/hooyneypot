import { access } from 'node:fs/promises';
import { build } from 'esbuild';
for (const file of ['public/index.html', 'src/app.js', 'src/radar.js', 'src/time.js', 'src/history.js', 'src/i18n.js', 'public/style.css', 'public/og-image.png', 'public/_routes.json', 'public/experiment.html', 'public/decoys.html', 'public/sitemap.xml', 'public/robots.txt', 'public/404.html']) await access(file);
await build({
  entryPoints: ['src/app.js'],
  outfile: 'public/app.bundle.js',
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  charset: 'utf8'
});
console.log('Browser bundle ready. Pages Functions are bundled by Wrangler at deploy time.');
