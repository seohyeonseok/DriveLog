import assert from 'node:assert/strict';
import { test } from 'node:test';

import { haversineM, summarize, travelHeading, type TrackPoint } from '../src/lib/metrics.ts';
import { downsample, projectRoute, routeRegion, speedSegments, toTrail } from '../src/lib/route.ts';

const M_PER_DEG_LAT = 111_195;
const pt = (sec: number, northM: number, speed: number | null, extra: Partial<TrackPoint> = {}) =>
  ({
    t: sec * 1000,
    lat: 37.5 + northM / M_PER_DEG_LAT,
    lon: 127,
    speed,
    accuracy: 5,
    altitude: null,
    ...extra,
  }) satisfies TrackPoint;
const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);

test('서울-부산 직선거리', () => {
  near(haversineM({ lat: 37.5665, lon: 126.978 }, { lat: 35.1796, lon: 129.0756 }), 325_000, 2000);
});

test('20m/s로 60초 주행', () => {
  const { stats } = summarize(Array.from({ length: 61 }, (_, i) => pt(i, i * 20, 20)));
  near(stats.distanceM, 1200, 1);
  assert.equal(stats.movingMs, 60_000);
  assert.equal(stats.maxSpeed, 20);
  near(stats.avgSpeed, 20, 0.05);
});

test('정차 중 GPS 흔들림은 거리와 이동 시간에 쌓이지 않는다', () => {
  const { stats } = summarize(Array.from({ length: 600 }, (_, i) => pt(i, i % 2 ? 4 : 0, 0.2)));
  assert.equal(stats.distanceM, 0);
  assert.equal(stats.movingMs, 0);
});

test('서행(0.8m/s)도 거리에는 반영된다', () => {
  const { stats } = summarize(Array.from({ length: 201 }, (_, i) => pt(i, i * 0.8, 0.8)));
  near(stats.distanceM, 160, 30);
});

test('오차가 크거나 순간이동한 좌표는 버린다', () => {
  const { stats, points } = summarize([
    pt(0, 0, 20),
    pt(1, 20, 20),
    pt(2, 5000, 20),
    pt(3, 900, 90, { accuracy: 300 }),
    pt(4, 80, 20),
  ]);
  assert.equal(points.length, 3);
  near(stats.distanceM, 80, 0.5);
  assert.equal(stats.maxSpeed, 20);
});

test('터널처럼 신호가 끊긴 구간은 직선으로 잇는다', () => {
  const { stats } = summarize([pt(0, 0, 20), pt(1, 20, 20), pt(121, 2420, 20)]);
  near(stats.distanceM, 2420, 1);
  assert.equal(stats.movingMs, 121_000);
});

test('속도가 없으면(null, iOS의 -1) 이동 거리로 추정한다', () => {
  for (const speed of [null, -1]) {
    const { stats } = summarize([pt(0, 0, speed), pt(1, 15, speed), pt(2, 30, speed)]);
    near(stats.maxSpeed, 15, 0.01);
  }
});

test('빈 기록', () => {
  assert.deepEqual(summarize([]).stats, { distanceM: 0, movingMs: 0, maxSpeed: 0, avgSpeed: 0 });
});

test('경로 투영: 북쪽이 위, 여백 안에 들어간다', () => {
  const xy = projectRoute(
    [
      { lat: 37, lon: 127, speed: 0 },
      { lat: 38, lon: 127.5, speed: 0 },
    ],
    100,
    200,
    10
  );
  assert.ok(xy[1].y < xy[0].y && xy[1].x > xy[0].x);
  for (const p of xy) assert.ok(p.x >= 9.99 && p.x <= 90.01 && p.y >= 9.99 && p.y <= 190.01);
  // 한 점뿐이어도 NaN 없이 가운데
  assert.deepEqual(projectRoute([{ lat: 37, lon: 127, speed: 0 }], 100, 200, 10), [
    { x: 50, y: 100, speed: 0 },
  ]);
});

test('속도 구간은 끊김 없이 이어진다', () => {
  const pts = [0, 1, 9, 10].map((speed, i) => ({ x: i, y: 0, speed }));
  const segs = speedSegments(pts, 10, 5);
  assert.deepEqual(segs.map((s) => s.step), [0, 4]);
  assert.equal(segs[0].pts.at(-1), segs[1].pts[0]);
});

test('솎아내기는 양 끝을 유지한다', () => {
  const out = downsample(Array.from({ length: 1000 }, (_, i) => i), 300);
  assert.equal(out.length, 300);
  assert.deepEqual([out[0], out.at(-1)], [0, 999]);
});

test('지도 영역은 경로 전체를 포함한다', () => {
  const r = routeRegion([
    { lat: 37, lon: 127, speed: 0 },
    { lat: 38, lon: 129, speed: 0 },
  ]);
  assert.deepEqual([r.latitude, r.longitude], [37.5, 128]);
  assert.ok(r.latitudeDelta > 1 && r.longitudeDelta > 2);
  // 한 지점이어도 영역이 0이 되지 않는다
  assert.ok(routeRegion([{ lat: 37, lon: 127, speed: 0 }]).latitudeDelta > 0);
});

test('진행 방향: 동쪽은 90도, 거의 움직이지 않았으면 null', () => {
  const east = [0, 1, 2].map((i) => ({ lat: 0, lon: i * 0.001 }));
  near(travelHeading(east)!, 90, 0.1);
  near(travelHeading([pt(0, 100, 10), pt(1, 0, 10)])!, 180, 0.1);
  assert.equal(travelHeading([pt(0, 0, 0), pt(1, 5, 0)]), null);
  assert.equal(travelHeading([]), null);
});

test('기록 중 경로: 최근 구간은 그대로, 오래된 구간만 솎아낸다', () => {
  const points = Array.from({ length: 5000 }, (_, i) => pt(i, i * 20, 20));
  const trail = toTrail(points);
  assert.equal(trail.length, 600);
  assert.equal(trail[0].lat, points[0].lat);
  assert.deepEqual(trail.slice(-300).map((p) => p.lat), points.slice(-300).map((p) => p.lat));
  assert.equal(toTrail(points.slice(0, 10)).length, 10);
});
