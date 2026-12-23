import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { LOOP } from '../src/timeline.ts';
import { AUDIO_PAD, Transport } from '../src/transport.ts';

/** Two clocks that drift apart, as a computer's system clock and sound card really do. */
let system = 0;
let card = 0;
const pass = (seconds: number): void => {
  system += seconds;
  card += seconds * 0.999;
};
let sounding: { offset: number }[] = [];

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

beforeEach(() => {
  [system, card, sounding] = [100, 5, []];
  Object.assign(globalThis, {
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }),
    AudioContext: class {
      destination = {};
      get currentTime() { return card; }
      createGain = () => ({ connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } });
      decodeAudioData = async () => ({});
      resume = async () => {};
    },
    AudioBufferSourceNode: class {
      private note = { offset: 0 };
      connect() {}
      start(_when: number, offset: number) { this.note.offset = offset; sounding.push(this.note); }
      stop() { sounding = sounding.filter((n) => n !== this.note); }
    },
  });
  Object.defineProperty(performance, 'now', { configurable: true, value: () => system * 1000 });
});

test('silent playback follows the system clock and wraps', () => {
  const film = new Transport('x');
  pass(LOOP + 3);
  near(film.now(), 3);
});

test('sound starts at the current picture, then leads the clock', async () => {
  const film = new Transport('x');
  pass(20);
  assert.equal(await film.toggleSound(), true);
  near(sounding[0].offset, AUDIO_PAD + 20);
  pass(10);
  near(film.now(), 20 + 9.99);
});

test('pausing silences the music and resuming brings it back in step', async () => {
  const film = new Transport('x');
  await film.toggleSound();
  pass(10);
  film.toggle();
  assert.equal(sounding.length, 0);
  pass(50);
  near(film.now(), 9.99);
  film.toggle();
  near(sounding[0].offset, AUDIO_PAD + 9.99);
});

test('sound can be switched off while paused, and stays off', async () => {
  const film = new Transport('x');
  await film.toggleSound();
  film.toggle();
  assert.equal(await film.toggleSound(), false);
  film.toggle();
  assert.equal(sounding.length, 0);
});

test('seeking moves picture and music together and never doubles the music', async () => {
  const film = new Transport('x');
  await film.toggleSound();
  film.seek(-5);
  near(film.now(), LOOP - 5);
  assert.equal(sounding.length, 1);
  near(sounding[0].offset, AUDIO_PAD + LOOP - 5);
});
