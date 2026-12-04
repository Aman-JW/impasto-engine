import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream' };
const require = createRequire(import.meta.url);
const THREE_DIR = path.dirname(require.resolve('three')); // works with hoisted installs too

// Serves the skill folder, plus the scene's own folder under /scene/.
export function serve(sceneDir, port = 0) {
  const server = http.createServer(async (req, res) => {
    try {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let base = ROOT, rel = p === '/' ? '/resources/player.html' : p;
      if (p.startsWith('/scene/')) { base = sceneDir; rel = p.slice(6); }
      else if (p.startsWith('/node_modules/three/build/')) { base = THREE_DIR; rel = p.slice(26); }
      else if (p.startsWith('/node_modules/three/addons/')) { base = path.resolve(THREE_DIR, '../examples/jsm'); rel = p.slice(27); }
      const file = path.join(base, rel);
      if (!file.startsWith(base + path.sep)) throw new Error('forbidden');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise(ok => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const scene = path.resolve(process.argv[2] || path.join(ROOT, 'examples/brush-title.json'));
  const s = await serve(path.dirname(scene), 5173);
  console.log(`Preview: http://127.0.0.1:${s.address().port}/?scene=/scene/${encodeURIComponent(path.basename(scene))}`);
}
