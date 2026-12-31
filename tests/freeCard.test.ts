import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clampOpacity,
  clampPosition,
  clampScale,
  centerX,
  estimateSize,
  MAX_SCALE,
  metricElementId,
  MIN_MAP_SCALE,
  MIN_OPACITY,
  MIN_SCALE,
  parseFreeTemplate,
  placeNewMetrics,
  seedFreeTemplate,
  serializeFreeTemplate,
  snapPosition,
  updateElement,
  withMapScale,
  type FreeTemplate,
} from '../src/lib/freeCard.ts';
import { projectRoute, routeAspect, routeMapRegion, withMapFooter } from '../src/lib/route.ts';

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

/** 보이는 요소들의 상자 (카드 비율) */
const boxes = (template: FreeTemplate, ratio: number) =>
  Object.entries(template.elements)
    .filter(([, e]) => !e.hidden)
    .map(([id, e]) => {
      const { w, h } = estimateSize(id, e.scale, ratio);
      return { id, x: centerX(e, w), y: e.y, w, h };
    });

type Box = ReturnType<typeof boxes>[number];
const overlaps = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1e-9 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1e-9;

test('새 지표는 빈 자리에 들어가고 옮겨 둔 지표는 그대로다', () => {
  for (const ratio of [1, 4 / 5, 9 / 16]) {
    const start = seedFreeTemplate('centerStack', ['distance', 'avg', 'time']);
    const moved = updateElement(start, metricElementId('distance'), { x: 0.3, y: 0.2 });
    const { template, centered } = placeNewMetrics(moved, {
      metricKeys: ['distance', 'avg', 'time', 'max'],
      sizes: {},
      cardRatio: ratio,
    });
    for (const id of Object.keys(moved.elements)) assert.deepEqual(template.elements[id], moved.elements[id]);
    const all = boxes(template, ratio);
    const added = all.find((b) => b.id === metricElementId('max'));
    assert.ok(added);
    const clash = all.filter((b) => b !== added && overlaps(added, b)).map((b) => b.id);
    // 빈 자리가 없을 때만 가운데에 겹쳐 두고, 그때는 선택하라고 알려준다
    if (centered) assert.deepEqual([centered, added.x, added.y], [metricElementId('max'), 0.5, 0.5]);
    else assert.deepEqual(clash, []);
  }
});

test('빈 자리가 없으면 새 지표를 가운데에 두고 알려준다', () => {
  const start = seedFreeTemplate('centerStack', ['distance']);
  const full = { metricKeys: ['distance', 'avg'], cardRatio: 1, sizes: { route: { w: 1, h: 2 } } };
  const { template, centered } = placeNewMetrics(start, full);
  assert.equal(centered, metricElementId('avg'));
  assert.equal(template.elements[metricElementId('avg')].x, 0.5);
  assert.equal(template.elements[metricElementId('avg')].y, 0.5);
  // 카드에 보이지 않는 요소는 자리를 차지하지 않는다
  assert.equal(placeNewMetrics(start, { ...full, ignore: ['route'] }).centered, null);
});

test('시작 배치는 어느 비율에서도 카드 안에 들어온다', () => {
  const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  for (const preset of ['centerStack', 'bottomBar', 'editorial'] as const) {
    for (const ratio of [1, 4 / 5, 9 / 16]) {
      for (let n = 1; n <= 5; n++) {
        for (const b of boxes(seedFreeTemplate(preset, keys.slice(0, n)), ratio)) {
          const where = `${preset} ${ratio} ${n} ${b.id}`;
          assert.ok(b.y - b.h / 2 > 0 && b.y + b.h / 2 < 1.01, where);
          assert.ok(b.x - b.w / 2 > -0.01 && b.x + b.w / 2 < 1.01, where);
        }
      }
    }
  }
});

test('지도를 켜면 저작권 표시가 남는 크기보다 작아지지 않는다', () => {
  const small = updateElement(seedFreeTemplate('centerStack', ['distance']), 'route', { scale: 0.5 });
  assert.equal(withMapScale(small).elements.route.scale, MIN_MAP_SCALE);
  const large = updateElement(small, 'route', { scale: 1.4 });
  assert.equal(withMapScale(large), large);
});

test('센터 스택의 시작 배치는 1:1에서도 서로 겹치지 않는다', () => {
  for (let n = 1; n <= 5; n++) {
    const all = boxes(seedFreeTemplate('centerStack', ['a', 'b', 'c', 'd', 'e'].slice(0, n)), 1);
    // 경로는 지도 때문에 크다. 글자 상자 어림값의 여유(1.5%)만큼은 맞닿을 수 있다.
    for (const a of all) for (const b of all) {
      if (a.id < b.id) assert.ok(!overlaps({ ...a, h: a.h - 0.015 }, { ...b, h: b.h - 0.015 }), `${n} ${a.id} ${b.id}`);
    }
  }
});

test('끄는 요소는 가장자리가 여백에 붙는다', () => {
  const s = snapPosition(0.27, 0.35, { w: 0.4, h: 0.1 });
  assert.ok(Math.abs(s.x - 0.28) < 1e-9);
  assert.equal(s.guideX, 0.08);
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

test('기록 스티커의 시작 배치는 어느 비율에서도 서로 겹치지 않고 지표마다 따로 놓인다', () => {
  for (const keys of [['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'b', 'c', 'd']]) {
    for (const showTitle of [true, false]) {
      const { elements } = seedFreeTemplate('record', keys, 'white', showTitle);
      assert.equal(elements.title.hidden, !showTitle);
      for (const key of keys) assert.ok(elements[metricElementId(key)]);
      for (const ratio of [4 / 5, 1, 9 / 16]) {
        const boxes = Object.entries(elements).map(([id, e]) => ({ id, x: e.x, y: e.y, ...estimateSize(id, e.scale, ratio) }));
        boxes.forEach((a, i) => {
          assert.ok(a.y - a.h / 2 >= 0 && a.y + a.h / 2 <= 1, `${a.id} ${ratio}`);
          for (const b of boxes.slice(i + 1)) {
            const apart = Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2;
            assert.ok(apart, `${a.id} ${b.id} ${ratio} ${showTitle}`);
          }
        });
      }
    }
  }
});

test('기록 스티커에서 온 브랜드는 Log만 주황이고, 색을 직접 고르면 전체에 적용된다', () => {
  const seeded = seedFreeTemplate('record', ['a'], 'white');
  assert.equal(seeded.elements.brand.accentLog, true);
  assert.equal(seedFreeTemplate('centerStack', ['a']).elements.brand.accentLog, undefined);
  assert.equal(parseFreeTemplate(serializeFreeTemplate(seeded))?.elements.brand.accentLog, true);
  assert.equal(updateElement(seeded, 'brand', { x: 0.3, scale: 1.2 }).elements.brand.accentLog, true);
  // 지금과 같은 색을 골라도 명시적인 선택이다
  const picked = updateElement(seeded, 'brand', { color: 'white' });
  assert.equal(picked.elements.brand.accentLog, undefined);
  assert.equal(picked.elements.brand.color, 'white');
});

test('템플릿에 배경과 글자색이 함께 저장되고, 모르는 값은 버린다', () => {
  const { elements } = seedFreeTemplate('record', ['a']);
  const saved = parseFreeTemplate(serializeFreeTemplate({ elements, background: 'transparent', stickerColor: 'black' }));
  assert.equal(saved?.background, 'transparent');
  assert.equal(saved?.stickerColor, 'black');
  const broken = parseFreeTemplate(JSON.stringify({ elements, background: 'video', stickerColor: 1 }));
  assert.ok(broken && !('background' in broken) && !('stickerColor' in broken));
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

test('저작권 자리를 덧붙여도 경로 위쪽의 배율과 자리는 그대로다', () => {
  const region = { latitude: 37.5, longitude: 127, latitudeDelta: 0.1, longitudeDelta: 0.1 };
  const wide = withMapFooter(region, 100, 25);
  assert.ok(Math.abs(wide.latitudeDelta / 125 - region.latitudeDelta / 100) < 1e-12);
  // 위쪽 끝은 움직이지 않는다
  assert.ok(Math.abs(wide.latitude + wide.latitudeDelta / 2 - 37.55) < 1e-9);
});

test('경로의 가로세로 비율은 실제 거리 기준이고, 멈춰 있던 기록도 계산된다', () => {
  const at = (lat: number, lon: number) => ({ lat, lon, speed: 1 });
  // 위도 60도에서는 경도 1도가 위도 1도의 절반 거리다
  assert.ok(Math.abs(routeAspect([at(59.95, 10), at(60.05, 10.2)]) - 1) < 0.01);
  assert.ok(routeAspect([at(37, 127), at(38, 127.1)]) < 0.2);
  assert.equal(routeAspect([at(37, 127), at(37, 127)]), 1);
  assert.equal(routeAspect([]), 1);
});
