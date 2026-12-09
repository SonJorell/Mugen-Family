import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * PWA (MOB-06): writes dist/precache.json, the list the service worker (public/sw.js) downloads on
 * install so the menu and the selection open offline. Fighters' animations and super files are not
 * listed: the service worker keeps each one the first time it is used. No plugin dependency.
 */
function precacheList(): Plugin {
  let outDir = 'dist';
  const walk = (dir: string): string[] => existsSync(dir)
    ? readdirSync(dir).flatMap(name => { const p = join(dir, name); return statSync(p).isDirectory() ? walk(p) : [p]; })
    : [];
  return {
    name: 'fighter-precache-list',
    apply: 'build',
    configResolved(config) { outDir = config.build.outDir; },
    closeBundle() {
      const rel = (file: string) => relative(outDir, file).split(sep).join('/');
      const all = walk(outDir).map(rel);
      const shell = all.filter(path =>
        path === 'index.html' || path === 'manifest.webmanifest' || path.startsWith('icons/')
        || /^assets\/[^/]+\.(js|css)$/.test(path)
        || path.startsWith('assets/fonts/')
        || (path.startsWith('assets/stages/') && !path.startsWith('assets/stages/smash/'))
        || /^assets\/menu\/[^/]+\.webp$/.test(path)
        || /^assets\/assists\/[^/]+-icon\.webp$/.test(path)
        || /^assets\/audio\/(?!super-|sfx-)[^/]+\.wav$/.test(path)
        || /^assets\/characters\/[^/]+\/manifest\.json$/.test(path));
      // The menu art of every fighter (paths in roster.ts).
      const roster = readFileSync('src/config/roster.ts', 'utf8');
      for (const [, art] of roster.matchAll(/menuArtPath:\s*'\/([^']+)'/g)) if (all.includes(art)) shell.push(art);
      // Each fighter's IDLE frames: the versus screen shows them before any fight.
      for (const manifestPath of shell.filter(p => p.endsWith('/manifest.json'))) {
        const manifest = JSON.parse(readFileSync(join(outDir, manifestPath), 'utf8'));
        for (const file of manifest.animations?.IDLE ?? []) {
          const path = (file.startsWith('/') ? file : `${manifest.assetPath}IDLE/${file}`).replace(/^\//, '');
          if (all.includes(path)) shell.push(path);
        }
      }
      const files = [...new Set(shell)].sort();
      const hash = createHash('sha1');
      for (const file of files) hash.update(file).update(readFileSync(join(outDir, file)));
      const version = hash.digest('hex').slice(0, 12);
      writeFileSync(join(outDir, 'precache.json'), JSON.stringify({ version, files }));
      // Browsers only reinstall a changed worker. Tell existing players when the menu art and idle sprites change.
      appendFileSync(join(outDir, 'sw.js'), `\n// Precache revision: ${version}\n`);
    },
  };
}

// BASE_PATH sets where the build is served from, e.g. "/Mugen-Family/" for GitHub Pages.
// Without it the build uses relative paths and works from any site root.
export default defineConfig({
  base: process.env.BASE_PATH || './',
  plugins: [precacheList()],
  optimizeDeps: {
    include: ['trystero'],
  },
  server: {
    port: 3000,
    open: false,
    host: true,
    // Network play (NET-LAN) in development: the room server of «npm run lan» answers at /lan.
    proxy: { '/lan': { target: 'ws://localhost:3030', ws: true } },
    watch: {
      usePolling: true,
      interval: 1000,
      ignored: ['**/*.mp4', '**/dist/**', '**/.git/**'],
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/phaser/')) return 'phaser';
          if (normalized.includes('/node_modules/trystero/') || normalized.includes('/node_modules/@trystero-p2p/')) return 'p2p';
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
});
