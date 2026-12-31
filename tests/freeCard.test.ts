import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clampOpacity,
  clampPosition,
  clampScale,
  ensureElements,
  MAX_SCALE,
  metricElementId,
  MIN_OPACITY,
  MIN_SCALE,
  parseFreeTemplate,
  seedFreeTemplate,
  serializeFreeTemplate,
  snapPosition,
  updateElement,
} from '../src/lib/freeCard.ts';
import { projectRoute, routeMapRegion } from '../src/lib/route.ts';

test('가운데·여백 근처로 끌면 스냅되고 가이드가 선다', () => {
  const center = snapPosition(0.49, 0.51);
  assert.equal(center.x, 0.5);
  assert.equal(center.y, 0.5);
  assert.equal(center.guideX, 0.5);
  assert.equal(center.guideY, 0.5);

  const edge = snapPosition(0.085, 0.3);
  assert.equal(edge.x, 0.08);
  assert.equal(edge.guideX, 0.08);
  assert.equal(edge.guideY, null);

  const free = snapPosition(0.3, 0.35);
  assert.deepEqual(free, { x: 0.3, y: 0.35, guideX: null, guideY: null });
});

test('요소는 카드 밖으로 완전히 나가지 않고 크기와 투명도가 제한된다', () => {
  assert.deepEqual(clampPosition(-1, 2), { x: 0.04, y: 0.97 });
  assert.equal(clampScale(0.1), MIN_SCALE);
  assert.equal(clampScale(9), MAX_SCALE);
  assert.equal(clampOpacity(0), MIN_OPACITY);
  assert.equal(clampOpacity(2), 1);

  const template = seedFreeTemplate('centerStack', ['distance']);
  const moved = updateElement(template, 'title', { x: 5, y: -5, scale: 9, opacity: 0 });
  assert.equal(moved.elements.title.x, 0.96);
  assert.equal(moved.elements.title.y, 0.03);
  assert.equal(moved.elements.title.scale, MAX_SCALE);
  assert.equal(moved.elements.title.opacity, MIN_OPACITY);
  // 없는 요소는 그대로 둔다
  assert.equal(updateElement(template, 'nope', { x: 0.5 }), template);
});

test('프리셋 시드는 감성마다 다른 시작 배치를 만든다', () => {
  const keys = ['distance', 'avg', 'time'];
  const stack = seedFreeTemplate('centerStack', keys);
  // 센터 스택: 지표는 가운데에 쌓이고 경로는 그 아래, 브랜드는 맨 아래
  assert.ok(keys.every((k) => stack.elements[metricElementId(k)].x === 0.5));
  assert.ok(stack.elements.route.y > stack.elements[metricElementId('time')].y);
  assert.equal(stack.elements.route.color, 'orange');
  assert.equal(stack.elements.brand.y, 0.94);

  const bar = seedFreeTemplate('bottomBar', keys);
  // 하단 바: 브랜드는 오른쪽 위, 지표는 아래 한 줄
  assert.equal(bar.elements.brand.align, 'right');
  assert.ok(keys.every((k) => bar.elements[metricElementId(k)].y === 0.9));
  assert.ok(bar.elements[metricElementId('distance')].x < bar.elements[metricElementId('time')].x);

  const editorial = seedFreeTemplate('editorial', [...keys, 'max']);
  // 에디토리얼: 첫 지표가 거대한 검은 숫자, 나머지는 작은 격자
  const hero = editorial.elements[metricElementId('distance')];
  assert.equal(hero.color, 'black');
  assert.ok(hero.scale > editorial.elements[metricElementId('avg')].scale);
});

test('새 지표가 생기면 기본 자리로 채우고 기존 배치는 유지한다', () => {
  const template = seedFreeTemplate('centerStack', ['distance']);
  const moved = updateElement(template, metricElementId('distance'), { x: 0.2, y: 0.2 });
  const ensured = ensureElements(moved, ['distance', 'avg']);
  assert.equal(ensured.elements[metricElementId('distance')].x, 0.2);
  assert.ok(ensured.elements[metricElementId('avg')]);
  assert.ok(ensured.elements.title && ensured.elements.route && ensured.elements.brand);
});

test('내 템플릿은 저장했다가 그대로 읽히고, 깨진 값은 버린다', () => {
  const template = { ...seedFreeTemplate('bottomBar', ['distance', 'avg']), routeStyle: 'map' as const };
  assert.deepEqual(parseFreeTemplate(serializeFreeTemplate(template)), template);

  assert.equal(parseFreeTemplate(null), null);
  assert.equal(parseFreeTemplate('{깨짐'), null);
  assert.equal(parseFreeTemplate('{"elements":{}}'), null);

  // 알 수 없는 색·글꼴·경로 스타일은 기본값으로, 범위 밖 값은 가둔다
  const parsed = parseFreeTemplate(
    JSON.stringify({
      routeStyle: 'nope',
      elements: {
        title: { x: 2, y: -1, scale: 99, color: 'nope', font: 'nope', align: 'nope', opacity: 0, hidden: 'yes' },
        broken: { x: 'a' },
      },
    })
  );
  assert.ok(parsed);
  assert.equal(parsed.routeStyle, undefined);
  assert.equal(parsed.elements.broken, undefined);
  assert.deepEqual(parsed.elements.title, {
    x: 0.96,
    y: 0.03,
    scale: MAX_SCALE,
    color: 'white',
    font: 'sans',
    align: 'center',
    opacity: MIN_OPACITY,
    hidden: false,
  });
});

test('옅은 지도 영역은 경로선 투영과 같은 맞춤이라 도로와 어긋나지 않는다', () => {
  const route = [
    { lat: 37.4, lon: 126.85, speed: 0 },
    { lat: 37.45, lon: 126.9, speed: 10 },
    { lat: 37.5, lon: 126.88, speed: 5 },
  ];
  const width = 420;
  const height = 340;
  const padding = 18;
  const region = routeMapRegion(route, width, height, padding);
  const pts = projectRoute(route, width, height, padding);
  const lonScale = Math.cos((region.latitude * Math.PI) / 180);
  // 지도 영역을 화면 좌표로 되돌리면 경로선 점과 같아야 한다
  route.forEach((p, i) => {
    const x = ((p.lon - region.longitude) * lonScale) / (region.longitudeDelta * lonScale) * width + width / 2;
    const y = height / 2 - ((p.lat - region.latitude) / region.latitudeDelta) * height;
    assert.ok(Math.abs(x - pts[i].x) < 0.01, `x ${x} vs ${pts[i].x}`);
    assert.ok(Math.abs(y - pts[i].y) < 0.01, `y ${y} vs ${pts[i].y}`);
  });
  // 아주 짧은 경로에서도 지나치게 확대되지 않는다
  const tiny = routeMapRegion([{ lat: 37.4, lon: 126.85, speed: 0 }, { lat: 37.4001, lon: 126.8501, speed: 0 }], width, height, padding);
  assert.ok(tiny.latitudeDelta >= 0.005);
});
