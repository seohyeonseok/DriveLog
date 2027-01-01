import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bannerKey,
  boxOf,
  cleanPoints,
  distanceAt,
  driveAt,
  fadeLength,
  findZoom,
  FADE_STEPS,
  fitView,
  groupDrives,
  MIN_UNIT_SECONDS,
  periodRange,
  pieces,
  planRecap,
  projector,
  recapSeconds,
  sliceTrack,
  suggestedPeriod,
  toTrack,
  unitTimes,
  VisitedRoads,
  type LatLon,
  type RecapDrive,
} from '../src/lib/recap.ts';

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime();
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

const ORIGIN = { lat: 37.5, lon: 127 };
const project = projector(ORIGIN);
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
  assert.equal(groupDrives(drives.slice(0, 24)).length, 24);
  const days = groupDrives(drives);
  assert.equal(days.length, 13);
  assert.deepEqual(days.flat(), drives.map((_, i) => i));
});

test('먼저 그린 범위보다 3배 이상 커지는 곳에서, 여럿이면 가장 크게 커지는 곳에서 한 번 줌아웃한다', () => {
  const box = (size: number) => ({ minX: 0, minY: 0, maxX: size, maxY: size / 2 });
  // 왕복 장거리도 첫 번째에서 줌아웃한다
  assert.deepEqual(findZoom([box(5000), box(6000), box(300_000), box(300_000)]), { unit: 2, before: box(6000) });
  // 4배보다 50배가 크다
  assert.equal(findZoom([box(1500), box(6000), box(300_000)])?.unit, 2);
  // 첫 주행이 장거리거나 모두 비슷하면 처음부터 전체 범위
  assert.equal(findZoom([box(300_000), box(5000)]), null);
  assert.equal(findZoom([box(5000), box(14_000)]), null);
  // 주차장에서 잠깐 움직인 기록 뒤의 동네 주행은 장거리가 아니다
  assert.equal(findZoom([box(60), box(2000)]), null);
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
  near(plan.zoomAt!, plan.drives[2].start);
  near(boxOf([{ x: plan.startBox.maxX, y: 0 }])!.maxX, 4000, 5);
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
