// After `vite build`: drops from dist/ what the published site never asks for, so each Vercel deploy is lighter.
// - jugadores.json (~60 MB): the source of jugadores.compact.json, which is what the app loads. It is kept only when
//   the compact file is missing, because then utils/playerCatalog.js falls back to it.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'dist');
const compact = path.join(dist, 'jugadores.compact.json');
const legacy = path.join(dist, 'jugadores.json');

if (fs.existsSync(compact) && fs.existsSync(legacy)) {
  const mb = (fs.statSync(legacy).size / 1e6).toFixed(0);
  fs.rmSync(legacy);
  console.log(`[prune-dist] dist/jugadores.json fuera del deploy (${mb} MB); la app usa jugadores.compact.json.`);
} else if (!fs.existsSync(compact)) {
  console.warn('[prune-dist] Falta dist/jugadores.compact.json: se deja jugadores.json como respaldo.');
}
