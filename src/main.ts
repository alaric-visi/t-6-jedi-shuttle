import './style.css';
import { clamp } from './math.ts';
import { Quality } from './quality.ts';
import { showAt } from './show.ts';
import { createStage } from './stage.ts';
import { BAR, LOOP } from './timeline.ts';
import { Transport } from './transport.ts';

const byId = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
};

/** One moment per shader variant: pad, cutaway, x-ray, hyperspace, re-entry. */
const WARM_BARS = [0, 13, 35.5, 43, 50.5];

/** Full-screen ship and pad, the most expensive kind of frame. */
const HEAVY_BAR = 2.5;

async function run(): Promise<void> {
  const canvas = byId('gl') as HTMLCanvasElement;
  const stage = createStage(canvas);
  const params = new URLSearchParams(location.search);
  let zoom = 1;

  const quality = new Quality(() => layout());
  const layout = () => {
    const [w, h] = [Math.max(1, innerWidth), Math.max(1, innerHeight)];
    const narrow = Math.max(1, (16 / 9 / (w / h)) ** 0.75);
    zoom = clamp(narrow / Math.min(narrow, 1.6), 1, 2.4);
    stage.resize(w, h, quality.tier);
  };
  layout();
  addEventListener('resize', layout);

  await stage.warm(WARM_BARS.map((b) => showAt(b * BAR, zoom)));
  document.body.classList.add('ready');

  if (params.has('capture')) {
    exposeCapture(stage);
    return;
  }

  quality.calibrate(() => stage.measure(showAt(HEAVY_BAR * BAR, zoom), 4));

  const transport = new Transport(`${import.meta.env.BASE_URL}soundtrack.m4a`);
  if (params.has('t')) transport.seek(Number(params.get('t')) || 0);
  bindControls(transport);

  let last = performance.now();
  const tick = (now: number) => {
    if (transport.playing) quality.sample((now - last) / 1000);
    last = now;
    stage.draw(showAt(transport.now(), zoom));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function bindControls(transport: Transport): void {
  const sound = byId('sound') as HTMLButtonElement;
  const label = byId('sound-label');
  const toggleSound = async () => {
    sound.disabled = true;
    try {
      const on = await transport.toggleSound();
      sound.setAttribute('aria-pressed', String(on));
      label.textContent = on ? 'Sound on' : 'Play sound';
    } catch (err) {
      console.error(err);
      label.textContent = "Sound couldn't load";
    }
    sound.disabled = false;
  };
  sound.addEventListener('click', toggleSound);

  const keys: Record<string, () => void> = {
    KeyM: toggleSound,
    Space: () => transport.toggle(),
    ArrowRight: () => transport.seek(transport.now() + 4 * BAR),
    ArrowLeft: () => transport.seek(transport.now() - 4 * BAR),
    KeyF: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
  };
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || !keys[e.code]) return;
    e.preventDefault();
    keys[e.code]();
  });

  let idle = 0;
  addEventListener('pointermove', () => {
    document.body.classList.remove('idle');
    clearTimeout(idle);
    idle = window.setTimeout(() => document.body.classList.add('idle'), 3500);
  });
}

/** Hooks for scripts/capture.ts: draw any moment on demand and hand back the pixels. */
function exposeCapture(stage: ReturnType<typeof createStage>): void {
  const canvas = stage.renderer.domElement;
  Object.assign(window, {
    shuttle: {
      LOOP,
      stage,
      resize: (w: number, h: number, pixels: number, samples: number) =>
        stage.resize(w, h, { pixels, samples, shadow: 2048 }),
      frame: (t: number, quality = 0.92) => {
        stage.draw(showAt(t));
        return canvas.toDataURL('image/jpeg', quality).split(',')[1];
      },
      time: (t: number, frames = 10) => stage.measure(showAt(t), frames),
      info: () => ({ ...stage.renderer.info.render, ...stage.renderer.info.memory }),
    },
  });
}

run().catch((err) => {
  console.error(err);
  const msg = byId('msg');
  msg.textContent = "This animation needs WebGL 2, which isn't available in this browser.";
  msg.hidden = false;
  document.body.classList.add('ready');
});
