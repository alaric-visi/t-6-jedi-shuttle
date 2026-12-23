import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lathe } from '../src/geometry.ts';

/** Which way the drawn side of the first wall triangle faces: positive is away from the axis. */
function facing(geo: ReturnType<typeof lathe>): number {
  const { position, normal } = geo.attributes;
  const [a, b, c] = [0, 1, 2].map((i) => {
    const v = geo.index!.getX(i);
    return [position.getX(v), position.getY(v), position.getZ(v)];
  });
  const [u, v] = [b, c].map((p) => p.map((x, i) => x - a[i]));
  const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const face = cross[1] * a[1] + cross[2] * a[2];
  const lit = normal.getY(0) * position.getY(0) + normal.getZ(0) * position.getZ(0);
  assert.equal(Math.sign(face), Math.sign(lit), 'lighting and drawn side disagree');
  return Math.sign(face);
}

test('a nose-to-tail outline faces outward and a tail-to-nose one inward', () => {
  assert.equal(facing(lathe([[2, 1], [6, 1]])), 1);
  assert.equal(facing(lathe([[6, 1], [2, 1]])), -1);
});
