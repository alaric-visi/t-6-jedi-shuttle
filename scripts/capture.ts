/**
 * Stills, benchmarks and the finished film, all drawn by the same code as the live page.
 *
 *   node scripts/capture.ts sheet --bars 0,2,4 --cols 4 --size 960x540 --out sheet.jpg
 *   node scripts/capture.ts still --bars 12 --size 1920x1080 --out still.jpg
 *   node scripts/capture.ts bench --size 1920x1080
 *   node scripts/capture.ts film --size 1920x1080 --fps 60 --from 0 --to 90 --out renders/film.mp4
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { BAR, BARS, LOOP } from '../src/timeline.ts';
import { AUDIO_PAD } from '../src/transport.ts';
import { openPage, type Page } from './chrome.ts';
import { AAC } from './dsp.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    bars: { type: 'string', default: Array.from({ length: 32 }, (_, i) => i * 2 + 1).join() },
    cols: { type: 'string', default: '4' },
    size: { type: 'string', default: '960x540' },
    samples: { type: 'string', default: '4' },
    fps: { type: 'string', default: '60' },
    from: { type: 'string', default: '0' },
    to: { type: 'string', default: String(LOOP) },
    out: { type: 'string' },
  },
});
const mode = positionals[0];
const [width, height] = values.size.split('x').map(Number);
const bars = values.bars.split(',').map(Number);

const frame = async (page: Page, t: number, quality = 0.92): Promise<Buffer> =>
  Buffer.from(await page.evaluate<string>(`shuttle.frame(${t}, ${quality})`), 'base64');

async function encode(args: string[], frames: AsyncIterable<Buffer>): Promise<void> {
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = once(ff, 'exit');
  for await (const jpg of frames) if (!ff.stdin.write(jpg)) await once(ff.stdin, 'drain');
  ff.stdin.end();
  const [code] = await done;
  if (code) throw new Error(`ffmpeg exited with ${code}`);
}

const modes: Record<string, (page: Page, out: string) => Promise<void>> = {
  async still(page, out) {
    writeFileSync(out, await frame(page, bars[0] * BAR, 0.95));
  },
  async sheet(page, out) {
    const cols = Number(values.cols);
    const rows = Math.ceil(bars.length / cols);
    async function* shots() {
      for (const b of bars) yield frame(page, b * BAR);
    }
    await encode(['-i', '-', '-vf', `tile=${cols}x${rows}:padding=4`, '-frames:v', '1', '-q:v', '3', out], shots());
  },
  async bench(page) {
    const rows = await page.evaluate<{ b: number; ms: number; calls: number; triangles: number }[]>(`(async () => {
      const rows = [];
      for (let b = 0.5; b < ${BARS}; b += 1) {
        const ms = shuttle.time(b * ${BAR});
        const { calls, triangles } = shuttle.info();
        rows.push({ b, ms, calls, triangles });
        await new Promise(requestAnimationFrame);
      }
      return rows;
    })()`);
    const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
    const worst = [...rows].sort((a, b) => b.ms - a.ms).slice(0, 6);
    console.log(`${width}x${height} samples ${values.samples}: median ${ms[ms.length >> 1].toFixed(1)} ms, worst ${ms.at(-1)!.toFixed(1)} ms`);
    console.log('slowest bars:', worst.map((r) => `${r.b}: ${r.ms.toFixed(1)} ms, ${r.calls} calls, ${(r.triangles / 1e6).toFixed(2)}M tris`).join(' | '));
    console.log('memory:', await page.evaluate(`({ jsHeapMB: Math.round(performance.memory.usedJSHeapSize / 1e6), ...shuttle.info() })`));
  },
  async film(page, out) {
    const fps = Number(values.fps);
    const [from, to] = [Math.round(Number(values.from) * fps), Math.round(Number(values.to) * fps)];
    async function* frames() {
      for (let i = from; i < to; i++) {
        yield frame(page, i / fps, 0.95);
        if ((i - from) % (fps * 10) === 0) console.log(`frame ${i} of ${to}`);
      }
    }
    const sound = 'public/soundtrack.m4a';
    const audio = existsSync(sound) ? ['-ss', String(AUDIO_PAD + from / fps), '-t', String((to - from) / fps), '-i', sound, '-c:a', AAC, '-b:a', '256k'] : [];
    await encode(
      ['-framerate', String(fps), '-i', '-', ...audio, '-c:v', 'libx264', '-preset', 'faster', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
      frames(),
    );
  },
};

if (!modes[mode]) throw new Error(`Unknown mode "${mode}". Use one of: ${Object.keys(modes).join(', ')}`);
const out = values.out ?? `renders/${mode}.${mode === 'film' ? 'mp4' : 'jpg'}`;
if (mode !== 'bench') mkdirSync(dirname(out), { recursive: true });

const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const page = await openPage(`${server.resolvedUrls!.local[0]}?capture`, width, height);
try {
  const started = performance.now();
  const ready = await page.evaluate<boolean>(`new Promise((resolve) => {
    const wait = setInterval(() => {
      if (window.shuttle) { clearInterval(wait); resolve(true); }
      else if (!document.getElementById('msg')?.hidden) { clearInterval(wait); resolve(false); }
    }, 50);
  })`);
  if (!ready) throw new Error('The page failed to start. See the messages above.');
  console.log(`scene ready in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  await page.evaluate(`shuttle.resize(${width}, ${height}, ${width * height}, ${values.samples})`);
  await modes[mode](page, out);
} finally {
  await page.close();
  await server.close();
}
