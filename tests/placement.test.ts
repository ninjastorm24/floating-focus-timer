import { deepStrictEqual, strictEqual } from 'node:assert';
import { test } from 'node:test';
import { anchors, placeCompact } from '../src/core/placement';

for (const [label, area, xs, ys] of [
  ['primary with bottom taskbar', { x: 0, y: 0, width: 1920, height: 1040 }, [12, 860, 1708], [12, 978]],
  ['secondary with left taskbar', { x: -1501, y: -180, width: 1461, height: 900 }, [-1489, -871, -252], [-168, 658]],
  ['scaled work area in DIP', { x: 0, y: 0, width: 1280, height: 680 }, [12, 540, 1068], [12, 618]],
  ['200% work area in DIP', { x: 0, y: 0, width: 960, height: 520 }, [12, 380, 748], [12, 458]],
] as const) {
  test(label, () => {
    anchors.forEach((anchor, index) => {
      deepStrictEqual(placeCompact(area, { width: 200, height: 50 }, anchor), {
        width: 200, height: 50, x: xs[index % 3], y: ys[Math.floor(index / 3)],
      });
    });
  });
}

test('reduces margins for tight fits and rejects invalid geometry', () => {
  const size = { width: 200, height: 50 };
  const area = { x: -5, y: 2, width: 201, height: 52 };
  deepStrictEqual(placeCompact(area, size, 'bottom-right'), { ...size, x: -4, y: 3 });
  for (const width of [0, 199, NaN]) strictEqual(placeCompact({ ...area, width }, size, 'top-left'), undefined);
  strictEqual(placeCompact(area, { ...size, height: 53 }, 'top-left'), undefined);
});
