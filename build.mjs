// Vercel build: minify the site into dist/. Each file stays its own file with the same name (no bundling),
// so the app, the service worker's file list and the /api functions (which import from the repo root) work as before.
// Only what the site serves is copied, so repo files like design/, README.md and firestore.rules aren't public.
import { build } from 'esbuild';
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';

const OUT = 'dist';
const SKIP = new Set(['build.mjs']);
const root = await readdir('.');
const js = root.filter(f => f.endsWith('.js') && !SKIP.has(f));
const css = root.filter(f => f.endsWith('.css'));

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);
await build({ entryPoints: [...js, ...css], outdir: OUT, minify: true, bundle: false, legalComments: 'none', logLevel: 'warning' });
for (const f of ['index.html', 'manifest.webmanifest', 'icons', 'splash']) await cp(f, `${OUT}/${f}`, { recursive: true });

let before = 0, after = 0;
for (const f of [...js, ...css]) { before += (await stat(f)).size; after += (await stat(`${OUT}/${f}`)).size; }
console.log(`Minified ${js.length + css.length} files: ${(before / 1024).toFixed(0)} KB → ${(after / 1024).toFixed(0)} KB`);
