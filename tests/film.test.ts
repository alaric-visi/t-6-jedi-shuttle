import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showAt, type Show } from '../src/show.ts';
import { LANDED_H } from '../src/spec.ts';
import { BAR, BARS, BEAT, BPM, CUE, GLITCHES, LOOP, zoneAt } from '../src/timeline.ts';
import { cityBlocks, contains, skyways } from '../src/world/layout.ts';

/** Every number in a frame, flattened, so two frames can be compared whole. */
function numbers(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (Array.isArray(value)) return value.flatMap(numbers);
  if (value && typeof value === 'object') return Object.values(value).flatMap(numbers);
  return [];
}
const picture = ({ t: _t, b: _b, ...rest }: Show): number[] => numbers(rest);
const biggestChange = (a: Show, b: Show): number => {
  const [x, y] = [picture(a), picture(b)];
  assert.equal(x.length, y.length);
  return Math.max(...x.map((v, i) => Math.abs(v - y[i])));
};

/** 30 moments a second, all the way round. */
const FRAMES = Array.from({ length: LOOP * 30 }, (_, i) => showAt(i / 30));

test('the loop is at least 80 seconds and a whole number of bars', () => {
  assert.ok(LOOP >= 80);
  assert.equal(BARS * BAR, LOOP);
  assert.ok(BPM > 165 && BPM < 180);
});

test('the film returns to its first frame', () => {
  assert.deepEqual(showAt(LOOP), showAt(0));
});

test('motion carries through the loop point without a jump', () => {
  const step = 1 / 60;
  // Sign lights jump on every beat by design, so they are compared with another beat below.
  const at = (t: number): Show => {
    const show = showAt(t);
    return { ...show, fx: { ...show.fx, beat: 0 } };
  };
  const across = biggestChange(at(LOOP - step), at(0));
  const before = biggestChange(at(LOOP - 2 * step), at(LOOP - step));
  const after = biggestChange(at(0), at(step));
  assert.ok(across <= 1.5 * Math.max(before, after) + 1e-6, `${across} against ${before} and ${after}`);

  const beatJump = (t: number): number => showAt(t).fx.beat - showAt(t - step).fx.beat;
  assert.ok(Math.abs(beatJump(LOOP) - beatJump(LOOP - BEAT)) < 0.02);
});

test('every value is finite', () => {
  for (const f of FRAMES) assert.ok(picture(f).every(Number.isFinite), `bar ${f.b}`);
});

test('world swaps happen only behind full cloud or a flash', () => {
  for (const cue of [CUE.cloudUp, CUE.jump, CUE.exit, CUE.cloudDown]) {
    const { fx } = showAt(cue * BAR);
    assert.ok(fx.whiteout > 0.99 || fx.flash > 0.9, `bar ${cue}`);
    assert.notEqual(zoneAt(cue - 0.01), zoneAt(cue));
  }
});

test('the ship is on its gear on the pad, and clear of the ground in the air', () => {
  for (const { b, zone, ship } of FRAMES) {
    if (zone !== 'city') continue;
    if (b < CUE.lift || b > CUE.touchdown) assert.ok(Math.abs(ship.pos.y - LANDED_H) < 0.02, `bar ${b}: ${ship.pos.y}`);
    else assert.ok(ship.pos.y >= LANDED_H - 0.02 || Math.hypot(ship.pos.x, ship.pos.z) > 60, `bar ${b}: ${ship.pos.y}`);
  }
});

test('neither the ship nor the camera enters a building', () => {
  const blocks = [...cityBlocks(), ...skyways()];
  assert.ok(blocks.length > 1000);
  const hits: string[] = [];
  for (const { b, zone, ship, cam } of FRAMES) {
    if (zone !== 'city') continue;
    for (const block of blocks) {
      if (contains(block, ship.pos, 5)) hits.push(`ship at bar ${b.toFixed(2)}`);
      if (contains(block, cam.eye, 0.5)) hits.push(`camera at bar ${b.toFixed(2)}`);
    }
  }
  assert.deepEqual([...new Set(hits)], []);
});

test('glitches are on the sixteenth-note grid', () => {
  for (const [bar] of GLITCHES) assert.equal((bar * 16) % 1, 0);
});
