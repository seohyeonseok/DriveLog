import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildCity } from '../src/lib/city.ts';

test('3D 도시: 매번 같고, 좌표가 유효하며, 경로가 화면 안에 있다', () => {
  for (const [w, h] of [[402, 560], [360, 480], [673, 571], [900, 500]]) {
    const city = buildCity(w, h);
    assert.deepEqual(city, buildCity(w, h));
    assert.ok(city.buildings.length > 100);
    for (const f of [...city.ground, ...city.buildings]) assert.doesNotMatch(f.d, /NaN|Infinity/);
    for (const p of city.route) assert.ok(p.x > 0 && p.x < w && p.y > 0 && p.y < h, `${w}x${h}: ${p.x},${p.y}`);
  }
});
