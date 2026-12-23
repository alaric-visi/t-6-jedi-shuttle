import * as THREE from 'three';
import { TAU, rng } from './math.ts';

function canvas2d(size: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

function dataTexture(data: Uint8Array<ArrayBuffer>, size: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Tileable cloud noise in 0..1. */
function fbm(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const rand = rng(seed);
  const out = new Float32Array(size * size);
  let amp = 0.5;
  let total = 0;
  for (let o = 0, n = cells; o < octaves; o++, n *= 2, amp *= 0.5) {
    const grid = Float32Array.from({ length: n * n }, rand);
    total += amp;
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * n;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const wy = fy * fy * (3 - 2 * fy);
      const r0 = (y0 % n) * n;
      const r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * n;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const wx = fx * fx * (3 - 2 * fx);
        const c0 = x0 % n;
        const c1 = (x0 + 1) % n;
        const top = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * wx;
        const low = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * wx;
        out[y * size + x] += amp * (top + (low - top) * wy);
      }
    }
  }
  return out.map((v) => v / total);
}

/** Four independent noise fields in one texture: soft, softer, fine, ridged. */
export function noiseMap(size = 512): THREE.DataTexture {
  const fields = [fbm(size, 6, 6, 11), fbm(size, 3, 5, 23), fbm(size, 24, 4, 37), fbm(size, 8, 6, 53)];
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = fields[0][i] * 255;
    data[i * 4 + 1] = fields[1][i] * 255;
    data[i * 4 + 2] = fields[2][i] * 255;
    data[i * 4 + 3] = (1 - Math.abs(fields[3][i] * 2 - 1)) * 255;
  }
  return dataTexture(data, size);
}

function redChannel(ctx: CanvasRenderingContext2D, size: number): Uint8Array {
  const rgba = new Uint32Array(ctx.getImageData(0, 0, size, size).data.buffer);
  return Uint8Array.from(rgba);
}

type Rect = { x: number; y: number; w: number; h: number };

function splitPanels(rect: Rect, rand: () => number, minSide: number): Rect[] {
  const { x, y, w, h } = rect;
  const long = Math.max(w, h);
  if (long < minSide * 2 || (long < minSide * 4 && rand() < 0.22)) return [rect];
  const k = [0.33, 0.5, 0.5, 0.62][Math.floor(rand() * 4)];
  const halves: Rect[] =
    w > h
      ? [{ x, y, w: w * k, h }, { x: x + w * k, y, w: w * (1 - k), h }]
      : [{ x, y, w, h: h * k }, { x, y: y + h * k, w, h: h * (1 - k) }];
  return halves.flatMap((r) => splitPanels(r, rand, minSide));
}

const grey = (v: number, a = 1): string => `rgba(${v | 0},${v | 0},${v | 0},${a})`;

function drawPanel(height: CanvasRenderingContext2D, tone: CanvasRenderingContext2D, r: Rect, rand: () => number): void {
  const inset = (ctx: CanvasRenderingContext2D, by: number) => ctx.rect(r.x + by, r.y + by, r.w - by * 2, r.h - by * 2);
  const fill = (ctx: CanvasRenderingContext2D, style: string, by = 0) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    inset(ctx, by);
    ctx.fill();
  };
  fill(height, grey(20));
  fill(height, grey(100), 2);
  fill(height, grey(128 + rand() * 12), 4);
  const base = 196 + rand() * 24 - (rand() < 0.12 ? 38 : 0);
  fill(tone, grey(92));
  fill(tone, grey(base), 2.5);

  const small = Math.min(r.w, r.h);
  const feature = rand();
  if (small > 70 && feature < 0.16) {
    // Louvred vent
    const n = Math.floor(r.h / 16);
    for (let i = 1; i < n - 1; i++) {
      for (const [ctx, v] of [[height, 40], [tone, 70]] as const) {
        ctx.fillStyle = grey(v);
        ctx.fillRect(r.x + 18, r.y + i * 16, r.w - 36, 6);
      }
    }
  } else if (small > 90 && feature < 0.36) {
    // Access hatch
    for (const [ctx, v] of [[height, 60], [tone, 110]] as const) {
      ctx.strokeStyle = grey(v);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(r.x + r.w * 0.22, r.y + r.h * 0.22, r.w * 0.56, r.h * 0.56, small * 0.1);
      ctx.stroke();
    }
  } else if (small > 60 && feature < 0.5) {
    fill(height, grey(152), small * 0.2);
    fill(tone, grey(base - 14), small * 0.2);
  }
  if (small > 48 && rand() < 0.65) {
    height.fillStyle = grey(168);
    tone.fillStyle = grey(base - 30);
    const gap = 24;
    const rivet = (x: number, y: number) => {
      height.fillRect(x - 2, y - 2, 4, 4);
      tone.fillRect(x - 2, y - 2, 4, 4);
    };
    for (let x = r.x + 11; x < r.x + r.w - 8; x += gap) [r.y + 11, r.y + r.h - 11].forEach((y) => rivet(x, y));
    for (let y = r.y + 11 + gap; y < r.y + r.h - 20; y += gap) [r.x + 11, r.x + r.w - 11].forEach((x) => rivet(x, y));
  }
}

/** Tileable plating shared by the ship, pad and shipyard. RG: normal. B: paint tone. A: roughness. */
export function hullDetailMap(size = 2048): THREE.DataTexture {
  const rand = rng(6);
  const height = canvas2d(size);
  const tone = canvas2d(size);
  for (const panel of splitPanels({ x: 0, y: 0, w: size, h: size }, rand, size / 26)) drawPanel(height, tone, panel, rand);
  for (let i = 0; i < 260; i++) {
    const [x, y, a, len] = [rand() * size, rand() * size, rand() * TAU, 8 + rand() * 60];
    tone.strokeStyle = grey(rand() < 0.5 ? 235 : 120, 0.35);
    tone.lineWidth = 0.7 + rand();
    tone.beginPath();
    tone.moveTo(x, y);
    tone.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    tone.stroke();
  }

  const h = redChannel(height, size);
  const c = redChannel(tone, size);
  const grime = fbm(size / 4, 6, 5, 91);
  const data = new Uint8Array(size * size * 4);
  const wrap = size - 1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = y * size + x;
      const i = at * 4;
      const dx = h[y * size + ((x + 1) & wrap)] - h[y * size + ((x - 1) & wrap)];
      const dy = h[((y + 1) & wrap) * size + x] - h[((y - 1) & wrap) * size + x];
      const dirt = grime[(y >> 2) * (size / 4) + (x >> 2)];
      data[i] = 128 - Math.max(-120, Math.min(120, dx * 1.1));
      data[i + 1] = 128 - Math.max(-120, Math.min(120, dy * 1.1));
      data[i + 2] = c[at] * (0.78 + 0.4 * dirt);
      data[i + 3] = 255 * Math.min(1, Math.max(0, 0.15 + dirt * 1.1 - (c[at] - 200) / 400));
    }
  }
  return dataTexture(data, size);
}

/** Landing pad paint. The canvas covers a square of side 2 * radius. */
export function padMap(size = 2048): THREE.CanvasTexture {
  const ctx = canvas2d(size);
  const rand = rng(41);
  const c = size / 2;
  ctx.fillStyle = '#565b63';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '20,22,26' : '150,150,150'},${0.02 + rand() * 0.05})`;
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 10 + rand() * 130, 6 + rand() * 50, rand() * TAU, 0, TAU);
    ctx.fill();
  }
  const ring = (r: number, width: number, style: string, dash: number[] = []) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width * size;
    ctx.setLineDash(dash.map((d) => d * size));
    ctx.beginPath();
    ctx.arc(c, c, r * size, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  // Scorch under the engines and the belly
  for (const [x, r] of [[-0.24, 0.17], [0.02, 0.2]] as const) {
    const g = ctx.createRadialGradient(c + x * size, c, 0, c + x * size, c, r * size);
    g.addColorStop(0, 'rgba(12,12,14,.6)');
    g.addColorStop(1, 'rgba(12,12,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  ring(0.468, 0.018, '#c98f1e', [0.022, 0.018]);
  ring(0.44, 0.004, '#c9c4b6');
  ring(0.36, 0.012, '#c9c4b6');
  ring(0.335, 0.003, '#a3302c');
  ring(0.17, 0.006, '#c9c4b6', [0.03, 0.012]);
  ctx.fillStyle = '#c9c4b6';
  for (let i = 0; i < 72; i++) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate((i / 72) * TAU);
    ctx.fillRect(0.375 * size, -size * 0.001, (i % 6 ? 0.012 : 0.04) * size, size * 0.002);
    ctx.restore();
  }
  // Centre line and approach chevrons, pointing along the ship
  ctx.fillRect(c - 0.33 * size, c - size * 0.002, 0.66 * size, size * 0.004);
  ctx.strokeStyle = '#c98f1e';
  ctx.lineWidth = size * 0.008;
  for (const x of [0.2, 0.235, 0.27]) {
    ctx.beginPath();
    ctx.moveTo(c + (x - 0.03) * size, c - 0.045 * size);
    ctx.lineTo(c + x * size, c);
    ctx.lineTo(c + (x - 0.03) * size, c + 0.045 * size);
    ctx.stroke();
  }
  ctx.font = `700 ${size * 0.05}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  for (const [text, y, turn] of [['T-6', 0.25, 0], ['PAD 07', -0.25, Math.PI]] as const) {
    ctx.save();
    ctx.translate(c, c + y * size);
    ctx.rotate(turn);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  // Drips and tyre marks
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = `rgba(15,15,18,${0.05 + rand() * 0.12})`;
    ctx.lineWidth = 2 + rand() * 8;
    ctx.beginPath();
    const [x, y] = [rand() * size, rand() * size];
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rand() * 200 - 100, y + rand() * 200 - 100, x + rand() * 400 - 200, y + rand() * 400 - 200);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(ctx.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
