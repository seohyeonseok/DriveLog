import assert from 'node:assert/strict';
import { test } from 'node:test';

import { driveInsights } from '../src/lib/insights.ts';
import { summarize, type TrackPoint } from '../src/lib/metrics.ts';
import { speedProfile } from '../src/lib/route.ts';

const M_PER_DEG = 111_195;
const near = (actual: number | null, expected: number, tolerance: number) =>
  assert.ok(actual !== null && Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);

/** 1초마다 속도(m/s)와 방향 변화(도)를 주면 그대로 달린 좌표를 만든다 */
function drive(steps: { v: number; turn?: number; alt?: number | null }[]): TrackPoint[] {
  let north = 0;
  let east = 0;
  let heading = 0;
  return steps.map(({ v, turn = 0, alt = null }, i) => {
    heading += turn;
    if (i > 0) {
      north += v * Math.cos((heading * Math.PI) / 180);
      east += v * Math.sin((heading * Math.PI) / 180);
    }
    // 적도 근처라 경도 1도와 위도 1도의 길이가 같다
    return { t: i * 1000, lat: north / M_PER_DEG, lon: east / M_PER_DEG, speed: v, accuracy: 5, altitude: alt };
  });
}
const times = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
const analyze = (steps: Parameters<typeof drive>[0], units: 'metric' | 'imperial' = 'metric') =>
  driveInsights(summarize(drive(steps)).points, units);

test('0–100km/h와 최대 가속·감속', () => {
  // 4m/s²로 가속, 8m/s²로 감속
  const steps = [
    ...times(5, () => ({ v: 0 })),
    ...times(8, (i) => ({ v: (i + 1) * 4 })),
    ...times(10, () => ({ v: 32 })),
    ...times(4, (i) => ({ v: 32 - (i + 1) * 8 })),
  ];
  const r = analyze(steps);
  near(r.sprintMs, 6700, 300);
  near(r.accelG, 4 / 9.81, 0.02);
  near(r.brakeG, 8 / 9.81, 0.02);
  near(analyze(steps, 'imperial').sprintMs, 6450, 300);
});

test('정지 상태에서 출발하지 않았거나 너무 느리게 빨라졌으면 가속 기록이 없다', () => {
  assert.equal(analyze(times(30, (i) => ({ v: 10 + i }))).sprintMs, null);
  assert.equal(analyze(times(80, (i) => ({ v: i * 0.5 }))).sprintMs, null);
});

test('한 번 튄 속도는 가속도로 세지 않는다', () => {
  near(analyze(times(30, (i) => ({ v: i === 15 ? 30 : 20 }))).accelG, 0, 0.01);
});

test('일정한 원을 돌면 횡가속도는 v·ω', () => {
  // 15m/s, 초당 10도 → 15 × 0.1745 = 2.62m/s²
  near(analyze(times(30, () => ({ v: 15, turn: 10 }))).cornerG, 2.62 / 9.81, 0.02);
  near(analyze(times(30, () => ({ v: 15 }))).cornerG, 0, 0.01);
});

test('코너 수: 직각 두 번과 S자는 세고, 차선 변경은 세지 않는다', () => {
  const straight = times(10, () => ({ v: 15 }));
  const right = times(5, () => ({ v: 15, turn: 18 }));
  const left = times(5, () => ({ v: 15, turn: -18 }));
  const lane = [{ v: 15, turn: 10 }, { v: 15, turn: -10 }];
  assert.equal(analyze([...straight, ...right, ...straight, ...right, ...straight]).corners, 2);
  assert.equal(analyze([...straight, ...right, ...left, ...straight]).corners, 2);
  assert.equal(analyze([...straight, ...lane, ...straight]).corners, 0);
});

test('가장 빠른 1km', () => {
  const steps = [...times(100, () => ({ v: 10 })), ...times(60, () => ({ v: 25 })), ...times(100, () => ({ v: 10 }))];
  near(analyze(steps).bestSplit, 25, 0.1);
  assert.equal(analyze(times(30, () => ({ v: 20 }))).bestSplit, null);
});

test('정차 횟수는 출발 전과 도착 후를 빼고, 짧은 멈춤은 세지 않는다', () => {
  const go = (n: number) => times(n, () => ({ v: 20 }));
  const stop = (n: number) => times(n, () => ({ v: 0 }));
  const r = analyze([...stop(20), ...go(30), ...stop(20), ...go(60), ...stop(3), ...go(10), ...stop(20)]);
  assert.equal(r.stops, 1);
  near(r.nonstopM, 1400, 25);
});

test('고도: 흔들림은 무시하고 오른 높이와 고도 차를 구한다', () => {
  const flat = analyze(times(300, (i) => ({ v: 20, alt: 50 + (i % 2 ? 4 : -4) })));
  assert.equal(flat.climbM, 0);
  // 100m 올랐다가 60m 내려온다
  const hill = analyze([
    ...times(101, (i) => ({ v: 20, alt: i })),
    ...times(60, (i) => ({ v: 20, alt: 99 - i })),
  ]);
  near(hill.climbM, 95, 10);
  near(hill.elevationRangeM, 97, 5);
  assert.equal(analyze(times(60, () => ({ v: 20 }))).climbM, null);
});

test('신호가 끊긴 구간에서는 순간값을 만들지 않는다', () => {
  const points = drive([...times(10, () => ({ v: 5 })), ...times(10, () => ({ v: 30 }))]).map((p, i) =>
    i < 10 ? p : { ...p, t: p.t + 60_000 }
  );
  near(driveInsights(points, 'metric').accelG, 0, 0.01);
});

test('빈 기록도 계산된다', () => {
  const r = driveInsights([], 'metric');
  assert.deepEqual([r.sprintMs, r.accelG, r.corners, r.bestSplit, r.stops, r.nonstopM], [null, null, 0, null, 0, 0]);
});

test('속도 분포: 가장 빠른 칸이 1, 칸보다 점이 적어도 채운다', () => {
  const route = [0, 10, 20].map((speed) => ({ lat: 0, lon: 0, speed }));
  assert.deepEqual(speedProfile(route, 3), [0, 0.5, 1]);
  assert.equal(speedProfile(route, 90).length, 90);
  assert.deepEqual(speedProfile([], 5), []);
  assert.deepEqual(speedProfile([route[0]], 2), [0, 0]);
});
