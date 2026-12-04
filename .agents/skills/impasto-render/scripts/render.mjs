#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { serve } from './server.mjs';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  out: { type: 'string', short: 'o', default: 'out/video.mp4' },
  still: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
if (o.help || !positionals[0]) {
  console.log('Usage: node scripts/render.mjs <scene.json> [-o out.mp4]\n       node scripts/render.mjs <scene.json> --still <seconds> -o frame.png');
  process.exit(o.help ? 0 : 1);
}
const scene = path.resolve(positionals[0]), out = path.resolve(o.out);
JSON.parse(await readFile(scene, 'utf8')); // fail early on bad JSON
await mkdir(path.dirname(out), { recursive: true });
const server = await serve(path.dirname(scene));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('console', m => m.type() === 'error' && console.error('[page]', m.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/?headless=1&scene=/scene/${encodeURIComponent(path.basename(scene))}`);
  await page.waitForFunction(() => window.impasto || window.impastoError, null, { timeout: 60000 });
  const info = await page.evaluate(() => window.impastoError ? { error: window.impastoError }
    : { fps: impasto.fps, duration: impasto.duration, width: impasto.width, height: impasto.height });
  if (info.error) throw new Error(info.error);
  const frame = async t => Buffer.from((await page.evaluate(t => {
    impasto.renderAt(t); return document.getElementById('c').toDataURL('image/png');
  }, t)).split(',')[1], 'base64');

  if (o.still !== undefined) {
    await writeFile(out, await frame(Number(o.still)));
  } else {
    const total = Math.round(info.duration * info.fps);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(info.fps), '-i', '-',
      '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
      { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok, no) => { ff.on('error', no); ff.on('close', c => c ? no(new Error('ffmpeg exited ' + c)) : ok()); });
    done.catch(() => {});
    for (let i = 0; i < total; i++) {
      if (!ff.stdin.write(await frame(i / info.fps))) await Promise.race([once(ff.stdin, 'drain'), done]);
      if (i % info.fps === 0) console.log(`frame ${i}/${total}`);
    }
    ff.stdin.end(); await done;
  }
  console.log('wrote', out);
} finally { await browser.close(); server.close(); }
