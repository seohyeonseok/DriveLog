import assert from 'node:assert/strict';
import { test } from 'node:test';

import { availableAligns, availablePositions, bigSizes, headerGap, shadeStops, STACK, stackSizes } from '../src/lib/shareOptions.ts';

const at = (ratio: number, count: number, showTitle = true) => ({ ratio, count, showTitle });

test('원래 자리와 같은 위치와 효과 없는 정렬은 보여 주지 않는다', () => {
  for (const layout of ['bottom', 'route', 'minimal', 'strip', 'telemetry'] as const) {
    assert.deepEqual(availablePositions(layout, at(4 / 5, 3)), ['default', 'top', 'center']);
  }
  assert.deepEqual(availableAligns('sheet'), ['default']);
  assert.ok(!availableAligns('big').includes('center'));
  assert.ok(!availableAligns('route').includes('left'));
});

test('카드를 가득 채우는 레이아웃은 자리가 남는 비율에서만 위치를 고른다', () => {
  assert.deepEqual(availablePositions('ring', at(4 / 5, 3)), ['default']);
  assert.deepEqual(availablePositions('ring', at(1, 3)), ['default']);
  assert.ok(availablePositions('ring', at(9 / 16, 3)).includes('bottom'));
  assert.deepEqual(availablePositions('big', at(1, 3)), ['default']);
  assert.ok(!availablePositions('sheet', at(4 / 5, 3)).includes('center'));
  assert.ok(availablePositions('sheet', at(9 / 16, 3)).includes('center'));
});

test('빅 넘버를 모아도 내용이 높이를 넘지 않는다', () => {
  for (const ratio of [4 / 5, 1, 9 / 16]) {
    for (const count of [1, 2, 3]) assert.ok(bigSizes(count, 100 / ratio - 22).spare >= 0, `${ratio} ${count}`);
  }
});

test('제목 줄 아래 간격은 내용이 붙을 때만 둔다', () => {
  assert.equal(headerGap('route', 'top', true), 4);
  assert.ok(headerGap('sheet', 'top', true) > 4);
  assert.equal(headerGap('big', 'center', true), 4);
  assert.equal(headerGap('route', 'default', true), 0);
  assert.equal(headerGap('route', 'top', false), 0);
});

test('기본 위치의 어둡기는 그대로이고, 옮기면 글자 자리가 가장 어둡다', () => {
  const base = [0.35, 0, 0.75] as const;
  const stops = (position: 'default' | 'top' | 'center', ratio: number) =>
    shadeStops('minimal', base, { position, level: 'default', ratio, showTitle: true });
  assert.deepEqual(stops('default', 1).map((s) => s.opacity), [0.35, 0, 0.75]);
  for (const ratio of [4 / 5, 1, 9 / 16]) {
    for (const position of ['top', 'center'] as const) {
      const s = stops(position, ratio);
      // 순서가 뒤집히면 그라데이션이 끊겨 보인다
      s.slice(1).forEach((stop, i) => assert.ok(stop.offset > s[i].offset));
      const darkest = Math.max(...s.map((x) => x.opacity));
      const where = s.filter((x) => x.opacity === darkest).map((x) => x.offset);
      const text = position === 'top' ? 0.2 : 0.5;
      assert.ok(where[0] <= text && where[where.length - 1] >= text * 0.9, `${position} ${ratio}`);
    }
  }
});

test('센터 스택은 1:1에서도 지표 3개·경로·브랜드가 카드 안에 들어온다', () => {
  // 1:1 카드에서 여백과 제목을 뺀 높이는 60 안팎이다
  const { scale } = stackSizes(3, 60);
  assert.ok(scale > 0.4 && scale < 1);
  const used = (3 * (STACK.label + STACK.value) * 1.25 + STACK.route + STACK.brand * 1.25 + 4 * STACK.gap) * scale;
  assert.ok(used <= 60 + 1e-9);
  // 자리가 넉넉하면 줄이지 않는다
  assert.equal(stackSizes(1, 200).scale, 1);
});
