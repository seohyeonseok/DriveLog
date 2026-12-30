/** 필터링된 GPS 좌표 → 드라이빙 지표. 센서를 따로 쓰지 않아 지난 기록에도 계산된다. 플랫폼 의존성이 없는 순수 로직이다. */
import type { Units } from './format';
import { haversineM, headingBetween, type TrackPoint } from './metrics.ts';

/** 잴 수 없었던 값은 null */
export type DriveInsights = {
  /** 정지 상태에서 100km/h(60mph)까지 걸린 가장 짧은 시간 */
  sprintMs: number | null;
  /** 최대 가속·감속·횡가속도, g */
  accelG: number | null;
  brakeG: number | null;
  cornerG: number | null;
  /** 45도 이상 꺾인 횟수 */
  corners: number;
  /** 가장 빨랐던 1km(1마일)의 평균 속도, m/s */
  bestSplit: number | null;
  /** 오른 높이의 합, m */
  climbM: number | null;
  /** 가장 높은 곳과 낮은 곳의 차이, m */
  elevationRangeM: number | null;
  /** 도중에 멈춘 횟수. 출발 전과 도착 후는 세지 않는다. */
  stops: number;
  /** 멈추지 않고 달린 가장 긴 거리, m */
  nonstopM: number;
};

export const SPRINT_SPEED = { metric: 100 / 3.6, imperial: (60 * 1609.344) / 3600 } as const;
export const SPLIT_DISTANCE = { metric: 1000, imperial: 1609.344 } as const;

const G = 9.80665;
/** 이보다 느리면 정차로 본다 */
const STOPPED_SPEED = 1;
/** 이보다 오래 멈춰야 정차 한 번으로 센다 */
const MIN_STOP_MS = 5000;
/** 좌표가 이보다 오래 끊기면(터널 등) 순간적인 값은 계산하지 않는다 */
const MAX_GAP_MS = 3000;
/** 교통 흐름을 따라 천천히 빨라진 것은 가속 기록으로 보지 않는다 */
const MAX_SPRINT_MS = 30_000;
/** 승용차가 낼 수 없는 값은 GPS 오류로 본다 */
const MAX_PLAUSIBLE_G = 2;
/** 이보다 느리면 좌표 오차 때문에 방향을 믿을 수 없다 */
const MIN_CORNER_SPEED = 5;

const CORNER_STEP_M = 25;
const CORNER_MIN_STEP_DEG = 6;
const CORNER_MIN_DEG = 45;
/** GPS 고도는 수 m씩 흔들린다. 이만큼 바뀌어야 오르내린 것으로 본다. */
const CLIMB_THRESHOLD_M = 10;

/** -180~180도 */
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

/** 한 번 튄 값을 없앤다 */
const median3 = (v: number[]) =>
  v.map((x, i) =>
    i === 0 || i === v.length - 1
      ? x
      : Math.max(Math.min(v[i - 1], x), Math.min(Math.max(v[i - 1], x), v[i + 1]))
  );

export function driveInsights(points: TrackPoint[], units: Units): DriveInsights {
  const speeds = median3(points.map((p) => Math.max(0, p.speed ?? 0)));
  return {
    sprintMs: sprint(points, speeds, SPRINT_SPEED[units]),
    ...forces(points, speeds),
    corners: countCorners(points),
    bestSplit: bestSplit(points, SPLIT_DISTANCE[units]),
    ...elevation(points, speeds),
    ...stops(points, speeds),
  };
}

function sprint(points: TrackPoint[], speeds: number[], target: number): number | null {
  let best: number | null = null;
  let start: number | null = null;
  // 좌표 사이의 시점은 속도가 일정하게 변했다고 보고 구한다
  const crossing = (i: number, v: number) =>
    points[i - 1].t +
    ((v - speeds[i - 1]) / (speeds[i] - speeds[i - 1])) * (points[i].t - points[i - 1].t);

  for (let i = 1; i < points.length; i++) {
    if (points[i].t - points[i - 1].t > MAX_GAP_MS) start = null;
    else if (speeds[i] < STOPPED_SPEED) start = null;
    else if (speeds[i - 1] < STOPPED_SPEED) start = crossing(i, STOPPED_SPEED);
    if (start !== null && speeds[i] >= target) {
      const ms = crossing(i, target) - start;
      if (ms <= MAX_SPRINT_MS && (best === null || ms < best)) best = ms;
      start = null;
    }
  }
  return best;
}

function forces(points: TrackPoint[], speeds: number[]) {
  /** from에서 dir 방향으로 minMs 이상 떨어진 좌표. 그 사이가 끊겼으면 -1 */
  const neighbor = (from: number, dir: 1 | -1, minMs: number) => {
    for (let i = from + dir; i >= 0 && i < points.length; i += dir) {
      if (Math.abs(points[i].t - points[i - dir].t) > MAX_GAP_MS) return -1;
      if (Math.abs(points[i].t - points[from].t) >= minMs) return i;
    }
    return -1;
  };
  const along: number[] = [];
  const across: number[] = [];
  for (let i = 0; i < points.length; i++) {
    // 좌표는 약 1초 간격이다. 앞뒤 1초로 가감속을, 앞뒤 2초로 방향 변화를 잰다.
    const a = neighbor(i, -1, 900);
    const b = neighbor(i, 1, 900);
    if (a >= 0 && b >= 0) {
      along.push((speeds[b] - speeds[a]) / ((points[b].t - points[a].t) / 1000) / G);
    }
    const c = neighbor(i, -1, 1800);
    const d = neighbor(i, 1, 1800);
    if (c >= 0 && d >= 0 && Math.min(speeds[c], speeds[i], speeds[d]) >= MIN_CORNER_SPEED) {
      const deg = turn(headingBetween(points[c], points[i]), headingBetween(points[i], points[d]));
      const rate = (Math.abs(deg) * Math.PI) / 180 / ((points[d].t - points[c].t) / 2000);
      across.push((speeds[i] * rate) / G);
    }
  }
  const peak = (values: number[]) => {
    const ok = median3(values).filter((v) => v <= MAX_PLAUSIBLE_G);
    return ok.length ? ok.reduce((m, v) => Math.max(m, v), 0) : null;
  };
  return { accelG: peak(along), brakeG: peak(along.map((v) => -v)), cornerG: peak(across) };
}

function countCorners(points: TrackPoint[]): number {
  let corners = 0;
  let sum = 0;
  let anchor = points[0];
  let heading: number | null = null;
  const close = () => {
    if (Math.abs(sum) >= CORNER_MIN_DEG) corners++;
    sum = 0;
  };
  for (const p of points) {
    const d = haversineM(anchor, p);
    if (d < CORNER_STEP_M) continue;
    const next = headingBetween(anchor, p);
    anchor = p;
    if (d > CORNER_STEP_M * 5) {
      // 신호가 끊겨 건너뛴 구간
      close();
      heading = null;
      continue;
    }
    const delta: number = heading === null ? 0 : turn(heading, next);
    heading = next;
    if (Math.abs(delta) < CORNER_MIN_STEP_DEG) close();
    else {
      if (sum * delta < 0) close();
      sum += delta;
    }
  }
  close();
  return corners;
}

function bestSplit(points: TrackPoint[], distance: number): number | null {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversineM(points[i - 1], points[i]));
  let best: number | null = null;
  let a = 0;
  for (let b = 1; b < points.length; b++) {
    while (a + 1 < b && cum[b] - cum[a + 1] >= distance) a++;
    const d = cum[b] - cum[a];
    if (d < distance) continue;
    const speed = d / ((points[b].t - points[a].t) / 1000);
    if (best === null || speed > best) best = speed;
  }
  return best;
}

function elevation(points: TrackPoint[], speeds: number[]) {
  // 멈춰 있을 때의 흔들림이 오르막으로 쌓이지 않게 달린 구간만 본다
  const raw = points.flatMap((p, i) =>
    p.altitude !== null && speeds[i] >= STOPPED_SPEED ? [p.altitude] : []
  );
  if (raw.length < 10) return { climbM: null, elevationRangeM: null };
  const smooth = raw.map((_, i) => {
    const w = raw.slice(Math.max(0, i - 4), i + 5);
    return w.reduce((s, v) => s + v, 0) / w.length;
  });
  let climbM = 0;
  let base = smooth[0];
  let min = base;
  let max = base;
  for (const h of smooth) {
    min = Math.min(min, h);
    max = Math.max(max, h);
    if (h - base >= CLIMB_THRESHOLD_M) {
      climbM += h - base;
      base = h;
    } else if (h < base) base = h;
  }
  return { climbM, elevationRangeM: max - min };
}

function stops(points: TrackPoint[], speeds: number[]) {
  let count = 0;
  let nonstopM = 0;
  let run = 0;
  let stoppedAt: number | null = null;
  let moved = false;
  for (let i = 0; i < points.length; i++) {
    if (speeds[i] < STOPPED_SPEED) {
      stoppedAt ??= points[i].t;
      continue;
    }
    if (stoppedAt !== null && points[i].t - stoppedAt >= MIN_STOP_MS) {
      if (moved) count++;
      run = 0;
    }
    stoppedAt = null;
    moved = true;
    if (i > 0) run += haversineM(points[i - 1], points[i]);
    nonstopM = Math.max(nonstopM, run);
  }
  return { stops: count, nonstopM };
}
