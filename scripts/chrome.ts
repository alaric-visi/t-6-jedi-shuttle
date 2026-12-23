/** Minimal Chrome DevTools driver: no dependencies, uses the Chrome already on this machine. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME =
  process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export interface Page {
  /** Evaluate an expression (promises are awaited) and return its JSON value. */
  evaluate: <T>(expression: string) => Promise<T>;
  close: () => Promise<void>;
}

export async function openPage(url: string, width: number, height: number): Promise<Page> {
  const profile = mkdtempSync(join(tmpdir(), 'shuttle-chrome-'));
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`,
      '--use-angle=metal',
      '--ignore-gpu-blocklist',
      '--enable-precise-memory-info',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--disable-background-networking',
      '--autoplay-policy=no-user-gesture-required',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );

  const endpoint = await new Promise<string>((resolve, reject) => {
    let log = '';
    proc.stderr.on('data', (chunk) => {
      log += chunk;
      const found = /DevTools listening on (ws:\S+)/.exec(log);
      if (found) resolve(found[1]);
    });
    proc.on('error', reject);
    proc.on('exit', () => reject(new Error(`Chrome exited early:\n${log}`)));
  });

  const socket = new WebSocket(endpoint);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));

  let nextId = 0;
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
      console.error('[page]', msg.params.args.map((a: any) => a.value ?? a.description).join(' ').slice(0, 1500));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      console.error('[page]', msg.params.exceptionDetails.exception?.description);
    }
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error.message));
    else waiter.resolve(msg.result);
  });
  const send = (method: string, params: object = {}, sessionId?: string): Promise<any> =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send('Page.enable', {}, sessionId);
  await send('Page.navigate', { url }, sessionId);

  return {
    async evaluate<T>(expression: string): Promise<T> {
      const res = await send(
        'Runtime.evaluate',
        { expression, awaitPromise: true, returnByValue: true, userGesture: true },
        sessionId,
      );
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
      }
      return res.result.value as T;
    },
    async close() {
      const gone = new Promise((resolve) => proc.once('exit', resolve));
      const impatient = setTimeout(() => proc.kill('SIGKILL'), 5000);
      await Promise.race([send('Browser.close').catch(() => proc.kill()), gone]);
      await gone;
      clearTimeout(impatient);
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
