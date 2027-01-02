import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bannerKey,
  cleanPoints,
  dayRange,
  distanceAt,
  driveAt,
  fadeLength,
  FADE_STEPS,
  groupDrives,
  MIN_UNIT_SECONDS,
  monthGrid,
  needsRecapGuide,
  periodRange,
  pickDay,
  pickedSource,
  pieces,
  planRecap,
  recapSeconds,
  sliceTrack,
  suggestedPeriod,
  toTrack,
  unitTimes,
  VisitedRoads,
  type LatLon,
  type RecapDrive,
} from '../src/lib/recap.ts';
import { between, cutShots, fitView, FPS, MIN_SHOT_SECONDS, STAGE, type Box } from '../src/lib/recapCamera.ts';
import { idealZoom, mapProjector, pickLabels, placeName, planMap, tileBox, tilesFor } from '../src/lib/recapMap.ts';

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime();
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

const ORIGIN = { lat: 37.5, lon: 127 };
const { project, world } = mapProjector(ORIGIN);
/** 기준점에서 동쪽 x, 남쪽 y 미터인 지점 */
const geo = (x: number, y: number): LatLon => ({
  lat: ORIGIN.lat - y / 111320,
  lon: ORIGIN.lon + x / (111320 * Math.cos((ORIGIN.lat * Math.PI) / 180)),
});
const line = (x0: number, y0: number, x1: number, y1: number, n = 50) =>
  Array.from({ length: n + 1 }, (_, i) => geo(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n));
const drive = (startedAt: number, points: LatLon[], distanceM: number): RecapDrive => ({
  startedAt,
  distanceM,
  movingMs: 60_000,
  points,
});

test('기간은 달력의 달을 따르고 1월의 지난달은 작년 12월이다', () => {
  const now = new Date(2027, 0, 1, 0, 30);
  assert.deepEqual(periodRange('lastMonth', now), { start: at(2026, 12, 1, 0), end: at(2027, 1, 1, 0) });
  assert.deepEqual(periodRange('thisMonth', now), { start: at(2027, 1, 1, 0), end: at(2027, 2, 1, 0) });
  assert.equal(bannerKey(now), '2027-01');
});

test('홈은 지난달을 먼저 권하고, 모자라면 이번 달, 둘 다 모자라면 권하지 않는다', () => {
  const now = new Date(2027, 1, 10);
  const jan = [1, 2, 3].map((d) => ({ startedAt: at(2027, 1, d) }));
  const feb = [1, 2, 3].map((d) => ({ startedAt: at(2027, 2, d) }));
  assert.equal(suggestedPeriod([...jan, ...feb], now), 'lastMonth');
  assert.equal(suggestedPeriod([...jan.slice(1), ...feb], now), 'thisMonth');
  assert.equal(suggestedPeriod([...jan.slice(1), ...feb.slice(1)], now), null);
});

test('기록이 1~2회면 13초, 3회부터 15초다', () => {
  assert.equal(recapSeconds(1), 13);
  assert.equal(recapSeconds(2), 13);
  assert.equal(recapSeconds(3), 15);
});

test('주행마다 0.25초를 보장하고 나머지를 거리에 비례해 9초를 채운다', () => {
  const times = unitTimes([400_000, 1000, 1000, 0]);
  for (const [a, b] of times) assert.ok(b - a >= MIN_UNIT_SECONDS - 1e-9);
  near(times[0][0], 0);
  near(times.at(-1)![1], 9);
  near(times[3][1] - times[3][0], MIN_UNIT_SECONDS);
  for (let i = 1; i < times.length; i++) near(times[i][0], times[i - 1][1]);
  near(unitTimes(Array(31).fill(1000)).at(-1)![1], 9);
});

test('24회까지는 주행마다, 넘으면 날짜별로 묶는다', () => {
  const drives = Array.from({ length: 25 }, (_, i) => ({ startedAt: at(2027, 1, 1 + Math.floor(i / 2), 8 + (i % 2)) }));
  assert.equal(groupDrives(drives.slice(0, 24)).units.length, 24);
  const { by, units: days } = groupDrives(drives);
  assert.equal(by, 'day');
  assert.equal(days.length, 13);
  assert.deepEqual(days.flat(), drives.map((_, i) => i));
});

const box = (size: number, x = 0): Box => ({ minX: x, minY: 0, maxX: x + size, maxY: size / 2 });
const timed = (list: [number, Box][]) => {
  let at = 0;
  return list.map(([seconds, b]) => ({ start: at, end: (at += seconds), box: b }));
};

test('크기가 비슷한 주행은 한 장면이고, 장거리와 동네 주행은 장면이 나뉜다', () => {
  assert.equal(cutShots(timed([[3, box(5000)], [3, box(7000)], [3, box(6000)]])).length, 1);
  const shots = cutShots(timed([[1, box(5000)], [1, box(6000)], [4, box(300_000)], [1, box(4000)], [1, box(5000)]]));
  assert.deepEqual(shots.map((s) => s.box.maxX), [6000, 300_000, 5000]);
  assert.deepEqual(shots.map((s) => [s.start, s.end]), [[0, 2], [2, 6], [6, 8]]);
});

test('짧은 주행이 이어져도 장면마다 최소 시간을 지킨다', () => {
  const shots = cutShots(timed(Array.from({ length: 24 }, (_, i) => [0.375, box(i % 2 ? 200_000 : 2000)])));
  for (const s of shots) assert.ok(s.end - s.start >= MIN_SHOT_SECONDS - 1e-9);
  near(shots[0].start, 0);
  near(shots.at(-1)!.end, 9);
  assert.equal(cutShots(timed([[0.5, box(2000)]])).length, 1);
});

test('멀리 떨어진 곳으로 옮길 때는 물러났다가 다가간다', () => {
  const a = fitView(box(5000));
  const b = fitView(box(5000, 300_000));
  const mid = between(a, b, 0.5);
  assert.ok(300_000 * mid.scale <= STAGE.width + 1);
  assert.deepEqual(between(a, b, 1), b);
});

test('아주 짧은 경로도 1km보다 좁게 확대하지 않는다', () => {
  assert.equal(fitView({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, 900, 800).scale, 0.8);
  near(fitView({ minX: 0, minY: 0, maxX: 9000, maxY: 100 }, 900, 800).scale, 0.1);
});

test('양 끝은 최대 200m, 짧은 주행은 25%까지 흐려지고 가장 바깥은 그리지 않는다', () => {
  assert.equal(fadeLength(10_000), 200);
  assert.equal(fadeLength(300), 75);
  for (const length of [60, 300, 10_000]) {
    const list = pieces(length, []);
    const edge = fadeLength(length) / FADE_STEPS;
    near(list[0].from, edge);
    near(list.at(-1)!.to, length - edge);
    for (let i = 1; i < list.length; i++) near(list[i].from, list[i - 1].to);
    assert.equal(list[0].level, 1);
    assert.equal(list.at(-1)!.level, 1);
    assert.ok(list.some((p) => p.level === FADE_STEPS));
  }
});

test('처음 간 구간은 조각이 나뉘고 빠지거나 겹치는 곳이 없다', () => {
  const list = pieces(10_000, [[100, 3000], [5000, 5400]]);
  for (let i = 1; i < list.length; i++) near(list[i].from, list[i - 1].to);
  near(list.filter((p) => p.fresh).reduce((s, p) => s + p.to - p.from, 0), 2900 + 400);
});

test('50m 이상 떨어진 길이 200m 이상 이어질 때만 처음 간 길이다', () => {
  const visited = new VisitedRoads();
  visited.add(toTrack(line(0, 0, 5000, 0).map(project), 5));
  const stretches = (points: LatLon[]) => visited.newStretches(toTrack(points.map(project), 5));
  // 같은 길을 GPS 오차만큼 벗어나 반대로 달린 경우
  assert.deepEqual(stretches(line(5000, 30, 0, 30)), []);
  // 나란한 다른 길
  assert.equal(stretches(line(0, 120, 5000, 120)).length, 1);
  // 150m만 벗어났다 돌아온 경우
  assert.deepEqual(stretches([...line(0, 0, 1000, 0), ...line(1000, 80, 1100, 80, 5), ...line(1100, 0, 2000, 0)]), []);
  // 아는 길을 달리다 새 길로 꺾은 경우
  const [[from, to]] = stretches([...line(0, 0, 2000, 0), ...line(2000, 0, 2000, 3000).slice(1)]);
  assert.ok(from > 2000 && from < 2120, String(from));
  near(to, 5000, 5);
});

test('구간 자르기는 선분 위의 정확한 지점에서 끊는다', () => {
  const track = toTrack([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 1);
  assert.deepEqual(sliceTrack(track, 50, 150), [{ x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }]);
  assert.deepEqual(sliceTrack(track, 20, 30), [{ x: 20, y: 0 }, { x: 30, y: 0 }]);
  assert.deepEqual(sliceTrack(track, 30, 30), []);
});

test('오차가 크거나 튄 좌표는 그리지 않는다', () => {
  const p = (t: number, x: number, accuracy: number | null = 5) => ({ t, accuracy, ...geo(x, 0) });
  const kept = cleanPoints([p(0, 0), p(1000, 20), p(2000, 90_000), p(3000, 60, 200), p(4000, 80)]);
  assert.equal(kept.length, 3);
});

test('계획은 날짜순이고 거리 합계가 끝에서 총 거리와 같다', () => {
  const plan = planRecap(
    [
      drive(at(2027, 1, 20), line(0, 0, 300_000, 0, 500), 300_000),
      drive(at(2027, 1, 3), line(0, 0, 4000, 0), 4000),
      drive(at(2027, 1, 22), line(300_000, 0, 0, 0, 500), 301_000),
      drive(at(2027, 1, 5), line(0, 0, 0, 5000), 5000),
    ],
    project,
    null
  )!;
  assert.equal(plan.seconds, 15);
  assert.deepEqual(plan.drives.map((d) => d.distanceM), [4000, 5000, 300_000, 301_000]);
  assert.equal(plan.longest, 3);
  // 동네에서는 가까이, 장거리에서는 멀리, 마지막에는 전체
  const seen = (t: number) => STAGE.width / plan.views[Math.round(t * FPS)].scale;
  assert.ok(seen(0) < 20_000, String(seen(0)));
  near(seen(15) / 300_000, 1, 0.01);
  assert.deepEqual(plan.views.at(-1), plan.views.at(-20));
  assert.equal(plan.views.length, 15 * FPS + 1);
  // 그리는 곳은 늘 화면 안에 있고, 카메라는 한 프레임에 크게 튀지 않는다
  plan.drives.forEach((d) => {
    for (let t = d.start + 0.05; t < d.end; t += 0.1) {
      const v = plan.views[Math.round((t + 2) * FPS)];
      const reached = (d.length * (t - d.start)) / (d.end - d.start);
      const piece = d.pieces.find((p) => p.to >= reached);
      if (!piece || d.distanceM < 100_000) continue;
      const head = piece.points.at(-1)!;
      const from = piece.points[0];
      const f = (reached - piece.from) / (piece.to - piece.from);
      const x = (from.x + (head.x - from.x) * f - v.cx) * v.scale;
      assert.ok(Math.abs(x) <= 540, `${t} ${x}`);
    }
  });
  for (let i = 1; i < plan.views.length; i++) {
    const jump = Math.abs(Math.log(plan.views[i].scale / plan.views[i - 1].scale));
    assert.ok(jump < 0.35, `${i} ${jump}`);
  }
  near(distanceAt(plan.drives, 0), 0);
  near(distanceAt(plan.drives, 9), 610_000, 1e-3);
  assert.equal(driveAt(plan.drives, 0), 0);
  assert.equal(driveAt(plan.drives, 9), 3);
  // 첫 달이면 처음 간 길을 구분하지 않는다
  assert.ok(plan.drives.every((d) => d.pieces.every((p) => !p.fresh)));
  // 그리는 좌표는 화면에 필요한 만큼만
  assert.ok(plan.drives.flatMap((d) => d.pieces).reduce((s, p) => s + p.points.length, 0) < 3000);
});

test('새 길은 그 기간에 처음 갈 때만 밝고, 다시 가면 평소 밝기다', () => {
  const visited = new VisitedRoads();
  visited.add(toTrack(line(0, 0, 3000, 0).map(project), 5));
  const plan = planRecap(
    [
      drive(at(2027, 1, 3), line(0, 0, 3000, 0), 3000),
      drive(at(2027, 1, 4), line(0, 2000, 3000, 2000), 3000),
      drive(at(2027, 1, 5), line(3000, 2010, 0, 2010), 3000),
    ],
    project,
    visited
  )!;
  assert.ok(plan.drives[0].pieces.every((p) => !p.fresh));
  assert.ok(plan.drives[1].pieces.every((p) => p.fresh));
  assert.ok(plan.drives[2].pieces.every((p) => !p.fresh));
});

test('기록이 두 번이면 하이라이트 없이 13초다', () => {
  const plan = planRecap(
    [drive(at(2027, 1, 3), line(0, 0, 3000, 0), 3000), drive(at(2027, 1, 4), line(0, 2000, 3000, 2000), 3000)],
    project,
    null
  )!;
  assert.equal(plan.seconds, 13);
  assert.equal(plan.longest, null);
});

test('좌표가 없으면 계획도 없다', () => {
  assert.equal(planRecap([], project, null), null);
});

const FRAME = { width: 1080, height: 1920 };

test('타일은 화면 전체를 빈틈없이 덮고 경로와 같은 자리에 놓인다', () => {
  const view = { cx: 1200, cy: -800, scale: 0.2 };
  const z = idealZoom(world, view.scale);
  const boxes = tilesFor(world, view, z, FRAME).map((t) => tileBox(world, t));
  const left = view.cx - 540 / view.scale;
  const top = view.cy - 850 / view.scale;
  for (const [x, y] of [[left, top], [left + 1080 / view.scale, top], [left, top + 1920 / view.scale], [left + 1080 / view.scale, top + 1920 / view.scale]])
    assert.ok(boxes.some((b) => x >= b.x && x <= b.x + b.side && y >= b.y && y <= b.y + b.side));
  // 서울 강남역 근처의 알려진 타일 번호
  const p = project({ lat: 37.4979, lon: 127.0276 });
  const found = tilesFor(world, { cx: p.x, cy: p.y, scale: 1 }, 14, FRAME).find((t) => {
    const b = tileBox(world, t);
    return p.x >= b.x && p.x < b.x + b.side && p.y >= b.y && p.y < b.y + b.side;
  });
  assert.deepEqual(found, { z: 14, x: 13973, y: 6348 });
});

test('지도는 장거리가 섞여도 적은 타일로 모든 프레임을 덮는다', () => {
  const plan = planRecap(
    [
      drive(at(2027, 1, 3), line(0, 0, 4000, 0), 4000),
      drive(at(2027, 1, 5), line(0, 0, 0, 9000), 9000),
      drive(at(2027, 1, 20), line(0, 0, 200_000, 200_000, 500), 300_000),
      drive(at(2027, 1, 22), line(200_000, 200_000, 0, 0, 500), 301_000),
      drive(at(2027, 1, 25), line(0, 0, 3000, 0), 3000),
    ],
    project,
    null
  )!;
  const map = planMap(world, plan.views, FRAME);
  assert.ok(map.tiles.length < 150, String(map.tiles.length));
  assert.equal(map.frames.length, plan.views.length);
  assert.ok(map.frames.every((f) => f.now.length > 0));
});

test('지명은 앱 언어로, 없으면 영어와 현지 이름으로', () => {
  const munich = { name: 'München', 'name:en': 'Munich', 'name:de': 'München', 'name:zh': '慕尼黑' };
  assert.equal(placeName(munich, 'de'), 'München');
  assert.equal(placeName(munich, 'zh-Hant'), '慕尼黑');
  assert.equal(placeName(munich, 'sv'), 'Munich');
  assert.equal(placeName({ name: '수원시' }, 'fr'), '수원시');
  assert.equal(placeName({}, 'fr'), '');
});

test('지명은 큰 것부터 겹치지 않게 놓는다', () => {
  const view = { cx: 0, cy: 0, scale: 1 };
  const place = (name: string, x: number, y: number, kind: number, rank: number) => ({ name, x, y, kind, rank });
  const labels = pickLabels(
    [{ from: 0, to: 5, view }],
    () => [place('작은읍', 10, 10, 2, 1), place('서울', 0, 0, 0, 2), place('수원', 0, 300, 0, 6), place('화면밖', 900, 0, 0, 1)],
    (s) => s.length * 30
  );
  assert.deepEqual(labels.map((l) => l.text), ['서울', '수원']);
});

test('파티클이 따라가는 끝점은 출발·도착 근처에서 없다', () => {
  const points = line(0, 0, 10_000, 0, 100);
  const plan = planRecap([drive(at(2026, 12, 3), points, 10_000)], project, null);
  assert.ok(plan);
  const tips = plan.tips.filter((p) => p !== null);
  assert.ok(tips.length > 100);
  const first = project(points[0]);
  const last = project(points[100]);
  for (const p of tips) {
    assert.ok(Math.hypot(p.x - first.x, p.y - first.y) > 195);
    assert.ok(Math.hypot(p.x - last.x, p.y - last.y) > 195);
  }
});

test('직접 고른 기간은 시작일과 종료일을 모두 포함한다', () => {
  assert.deepEqual(dayRange(new Date(2026, 11, 30), new Date(2026, 11, 31)), {
    start: new Date(2026, 11, 30).getTime(),
    end: new Date(2027, 0, 1).getTime(),
  });
});

test('달력은 시작일 다음에 종료일을 고르고, 앞선 날을 누르면 새로 시작한다', () => {
  const d = (n: number) => new Date(2026, 11, n);
  const first = pickDay(null, d(5));
  assert.deepEqual(first, { first: d(5), last: d(5), open: true });
  const both = pickDay(first, d(9));
  assert.deepEqual(both, { first: d(5), last: d(9), open: false });
  assert.deepEqual(pickDay(first, d(2)), { first: d(2), last: d(2), open: true });
  assert.deepEqual(pickDay(both, d(20)), { first: d(20), last: d(20), open: true });
});

test('달력 한 달은 일요일부터 시작하는 7칸씩이다', () => {
  const weeks = monthGrid(2026, 11);
  assert.ok(weeks.every((w) => w.length === 7));
  assert.equal(weeks[0].findIndex((d) => d !== null), 2);
  assert.equal(weeks.flat().filter(Boolean).length, 31);
});

test('주행한 날이 36일을 넘으면 일요일에 시작하는 주별로 묶는다', () => {
  const daily = (n: number) => Array.from({ length: n }, (_, i) => ({ startedAt: at(2026, 11, 1 + i) }));
  assert.equal(groupDrives(daily(36)).units.length, 36);
  const { by, units: weeks } = groupDrives(daily(61));
  assert.equal(by, 'week');
  assert.equal(weeks.length, 9);
  assert.ok(weeks.every((w) => new Date(daily(61)[w[0]].startedAt).getDay() === 0));
  assert.deepEqual(weeks.flat(), daily(61).map((_, i) => i));
});

test('주가 36주를 넘으면 월별로, 월이 36개월을 넘으면 연별로 묶어 최소 시간을 지킨다', () => {
  const weekly = (n: number) => Array.from({ length: n }, (_, i) => ({ startedAt: at(2020, 1, 5 + i * 7) }));
  const monthly = (n: number) => Array.from({ length: n * 2 }, (_, i) => ({ startedAt: at(2020, 1 + Math.floor(i / 2), 1 + (i % 2) * 14) }));
  const sizes = [groupDrives(weekly(37)), groupDrives(monthly(36)), groupDrives(monthly(37))].map((g) => [g.by, g.units.length]);
  assert.deepEqual(sizes, [['month', 9], ['month', 36], ['year', 4]]);
  for (const list of [weekly(37), monthly(37)]) {
    const { units } = groupDrives(list);
    assert.deepEqual(units.flat(), list.map((_, i) => i));
    for (const [a, b] of unitTimes(units.map(() => 1))) assert.ok(b - a >= MIN_UNIT_SECONDS - 1e-9);
  }
});

test('직접 고른 기록은 날짜순이고 기간은 첫날부터 마지막 날까지다', () => {
  const drives = [
    { id: 3, startedAt: at(2026, 12, 20, 22) },
    { id: 2, startedAt: at(2026, 12, 15) },
    { id: 1, startedAt: at(2026, 12, 10) },
  ];
  assert.deepEqual(pickedSource(drives, new Set([3, 1, 99])), {
    range: { start: at(2026, 12, 10, 0), end: at(2026, 12, 21, 0) },
    ids: [1, 3],
  });
  assert.equal(pickedSource(drives, new Set()), null);
  assert.equal(pickedSource(drives, new Set([99])), null);
});

test('고르지 않은 기록이 먼저 달린 길은 처음 간 길이 아니다', () => {
  const road = line(0, 2000, 3000, 2000);
  const plan = (skippedAt: number) =>
    planRecap(
      [drive(at(2027, 1, 3), line(0, 0, 3000, 0), 3000), drive(at(2027, 1, 5), road, 3000)],
      project,
      new VisitedRoads(),
      [{ startedAt: skippedAt, track: toTrack(road.map(project), 10) }]
    )!;
  const fresh = (p: ReturnType<typeof plan>) => p.drives.map((d) => d.pieces.some((x) => x.fresh));
  assert.deepEqual(fresh(plan(at(2027, 1, 4))), [true, false]);
  assert.deepEqual(fresh(plan(at(2027, 1, 6))), [true, true]);
  // 고르지 않은 기록은 그리거나 합계에 넣지 않는다
  assert.equal(plan(at(2027, 1, 4)).totals.count, 2);
});

test('리캡 안내는 기록이 3개를 넘은 뒤부터다', () => {
  assert.equal(needsRecapGuide(3), false);
  assert.equal(needsRecapGuide(4), true);
});
