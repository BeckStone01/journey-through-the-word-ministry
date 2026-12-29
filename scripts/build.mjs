import { cp, lstat, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const published = resolve(root, 'dist');
if (dirname(published) !== root) throw Error('Invalid publishing directory');

const existing = await lstat(published).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
if (existing?.isSymbolicLink()) throw Error('The publishing directory is a link');
await rm(published, { force: true, recursive: true });
await mkdir(published);

const publicPaths = [
  'index.html', 'give.html', 'privacy.html', 'thank-you.html', 'styles.css',
  'script.js', 'images', 'author'
];
for (const name of publicPaths) {
  await cp(join(root, name), join(published, name), { recursive: true });
}
