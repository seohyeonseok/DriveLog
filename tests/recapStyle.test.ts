import assert from 'node:assert/strict';
import test from 'node:test';

import { applyPreset, cleanText, DEFAULT_RECAP_STYLE, isPresetChanged, parseRecapStyle } from '../src/lib/recapStyle.ts';

test('저장한 꾸미기가 없거나 깨졌으면 기본 감성으로 시작한다', () => {
  for (const json of [null, '', '{', 'null', '3']) assert.deepEqual(parseRecapStyle(json), DEFAULT_RECAP_STYLE);
});

test('꾸미기를 저장하고 다시 읽으면 같다', () => {
  const style = { ...applyPreset(DEFAULT_RECAP_STYLE, 'vivid'), route: 'mint' as const, map: false, brand: false };
  assert.deepEqual(parseRecapStyle(JSON.stringify(style)), style);
});

test('모르는 선택지는 그 프리셋의 값으로 바꾼다', () => {
  const style = parseRecapStyle('{"preset":"vivid","route":"purple","glow":"weak"}');
  assert.equal(style.route, 'pink');
  assert.equal(style.glow, 'weak');
});

test('프리셋은 세부 값을 한 번에 바꾸지만 지도와 브랜드는 그대로 둔다', () => {
  const style = applyPreset({ ...DEFAULT_RECAP_STYLE, map: false, brand: false, route: 'blue' }, 'plain');
  assert.equal(style.route, 'white');
  assert.equal(style.glow, 'none');
  assert.equal(style.map, false);
  assert.equal(style.brand, false);
  assert.equal(isPresetChanged(style), false);
  assert.equal(isPresetChanged({ ...style, glow: 'strong' }), true);
});

test('문구는 공백을 정리하고 길이를 자른다', () => {
  assert.equal(cleanText('  겨울\n  바다  ', 20), '겨울 바다');
  assert.equal(cleanText('   ', 20), '');
  assert.equal([...cleanText('가'.repeat(25), 20)].length, 20);
});
