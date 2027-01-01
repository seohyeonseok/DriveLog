/**
 * 월간 리캡 영상의 계산. 기간, 시간 배분, 처음 간 길, 줌아웃, 경로 조각을 정한다.
 * React Native를 import하지 않아 테스트로 직접 실행한다. 그리기는 recapVideo.ts에 있다.
 */
import { haversineM, type TrackPoint } from './metrics.ts';

// ── 기간 ─────────────────────────────────────────────

export type RecapPeriod = 'lastMonth' | 'thisMonth';

/** 이 횟수부터 홈에서 리캡을 권하고, 영상에 하이라이트를 넣는다 */
export const RECAP_MIN_DRIVES = 3;

/** 기간의 시작과 끝(끝은 포함하지 않음). 기기 시간대의 달력을 따른다. */
export function periodRange(period: RecapPeriod, now: Date): { start: number; end: number } {
  const shift = period === 'lastMonth' ? -1 : 0;
  return {
    start: new Date(now.getFullYear(), now.getMonth() + shift, 1).getTime(),
    end: new Date(now.getFullYear(), now.getMonth() + shift + 1, 1).getTime(),
  };
}

export const inRange = <T extends { startedAt: number }>(drives: T[], { start, end }: { start: number; end: number }) =>
  drives.filter((d) => d.startedAt >= start && d.startedAt < end);

/** 홈에서 권할 기간. 지난달이 먼저이고, 기록이 모자라면 이번 달, 둘 다 모자라면 null */
export function suggestedPeriod(drives: { startedAt: number }[], now: Date): RecapPeriod | null {
  return (
    (['lastMonth', 'thisMonth'] as const).find(
      (p) => inRange(drives, periodRange(p, now)).length >= RECAP_MIN_DRIVES
    ) ?? null
  );
}

/** 배너를 닫은 달을 기억하는 값. 달이 바뀌면 달라져 새 리캡을 다시 알린다. */
export const bannerKey = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

// ── 좌표 ─────────────────────────────────────────────

export type XYPoint = { x: number; y: number };
export type LatLon = Pick<TrackPoint, 'lat' | 'lon'>;
/** 경로를 미터 평면에 옮긴 것. d는 출발부터의 길이(m) */
export type Track = (XYPoint & { d: number })[];
export type Box = { minX: number; minY: number; maxX: number; maxY: number };

const METERS_PER_DEGREE = 111320;
const MAX_ACCURACY_M = 50;
/** 이보다 빠른 이동(360km/h)은 GPS 튐으로 본다 */
const MAX_PLAUSIBLE_SPEED = 100;

/** 오차가 크거나 튄 좌표를 버린다 */
export function cleanPoints(points: Pick<TrackPoint, 't' | 'lat' | 'lon' | 'accuracy'>[]): LatLon[] {
  const out: typeof points = [];
  for (const p of points) {
    if (p.accuracy !== null && p.accuracy > MAX_ACCURACY_M) continue;
    const prev = out.at(-1);
    if (prev) {
      const dt = (p.t - prev.t) / 1000;
      if (dt <= 0 || haversineM(prev, p) / dt > MAX_PLAUSIBLE_SPEED) continue;
    }
    out.push(p);
  }
  return out;
}

/** 위경도를 기준점에서의 미터로 바꾼다. 위쪽이 북쪽이고 y는 아래로 커진다. */
export function projector(origin: LatLon) {
  const kx = METERS_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180);
  return (p: LatLon): XYPoint => ({ x: (p.lon - origin.lon) * kx, y: (origin.lat - p.lat) * METERS_PER_DEGREE });
}

/** 가까운 좌표를 솎고 누적 길이를 붙인다. 정차 중 흔들림도 함께 사라진다. 양 끝은 남긴다. */
export function toTrack(points: XYPoint[], minStep: number): Track {
  const out: Track = [];
  points.forEach((p, i) => {
    const prev = out.at(-1);
    const step = prev ? Math.hypot(p.x - prev.x, p.y - prev.y) : 0;
    if (!prev) out.push({ x: p.x, y: p.y, d: 0 });
    else if (step >= minStep || (i === points.length - 1 && step > 0)) out.push({ x: p.x, y: p.y, d: prev.d + step });
  });
  return out;
}

const trackLength = (track: Track) => track.at(-1)?.d ?? 0;

/** 경로에서 길이 from~to 구간만 잘라낸다. 끝점은 선분 위에서 정확히 자른다. */
export function sliceTrack(track: Track, from: number, to: number): XYPoint[] {
  if (track.length < 2 || to <= from) return [];
  const at = (i: number, d: number): XYPoint => {
    const a = track[i - 1];
    const b = track[i];
    const f = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };
  const out: XYPoint[] = [];
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1];
    const b = track[i];
    if (b.d <= from) continue;
    if (a.d >= to) break;
    if (out.length === 0) out.push(at(i, Math.max(from, a.d)));
    out.push(b.d > to ? at(i, to) : { x: b.x, y: b.y });
  }
  return out;
}

export function boxOf(points: XYPoint[]): Box | null {
  if (points.length === 0) return null;
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    box.minX = Math.min(box.minX, p.x);
    box.minY = Math.min(box.minY, p.y);
    box.maxX = Math.max(box.maxX, p.x);
    box.maxY = Math.max(box.maxY, p.y);
  }
  return box;
}

const union = (a: Box | null, b: Box | null): Box | null =>
  !a || !b
    ? (a ?? b)
    : {
        minX: Math.min(a.minX, b.minX),
        minY: Math.min(a.minY, b.minY),
        maxX: Math.max(a.maxX, b.maxX),
        maxY: Math.max(a.maxY, b.maxY),
      };

/** 가로와 세로 중 큰 쪽 */
const spanOf = (b: Box) => Math.max(b.maxX - b.minX, b.maxY - b.minY);

// ── 처음 간 길 ─────────────────────────────────────────

/** 예전 경로에서 이만큼 떨어져야 처음 간 길로 본다. 도심 GPS 오차(10~30m)보다 넉넉하다. */
export const NEW_ROAD_M = 50;
/** 그런 구간이 이만큼 이어져야 한다. GPS가 잠깐 튄 곳이 깜빡이지 않게 한다. */
export const NEW_ROAD_RUN_M = 200;
const SAMPLE_M = 20;

/** 지나간 길을 기억하는 격자. 같은 길을 여러 번 달려도 한 번만 저장한다. */
export class VisitedRoads {
  private readonly cells = new Map<string, number[]>();

  private near(x: number, y: number, radius: number): boolean {
    const cx = Math.floor(x / NEW_ROAD_M);
    const cy = Math.floor(y / NEW_ROAD_M);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cy - 1; j <= cy + 1; j++) {
        const cell = this.cells.get(`${i},${j}`);
        if (!cell) continue;
        for (let k = 0; k < cell.length; k += 2) {
          if (Math.hypot(cell[k] - x, cell[k + 1] - y) <= radius) return true;
        }
      }
    }
    return false;
  }

  add(track: Track) {
    for (const p of resample(track)) {
      if (this.near(p.x, p.y, SAMPLE_M / 2)) continue;
      const key = `${Math.floor(p.x / NEW_ROAD_M)},${Math.floor(p.y / NEW_ROAD_M)}`;
      const cell = this.cells.get(key);
      if (cell) cell.push(p.x, p.y);
      else this.cells.set(key, [p.x, p.y]);
    }
  }

  /** 처음 간 구간들. 출발부터의 길이로 [시작, 끝] */
  newStretches(track: Track): [number, number][] {
    const out: [number, number][] = [];
    let start: number | null = null;
    const close = (end: number) => {
      if (start !== null && end - start >= NEW_ROAD_RUN_M) out.push([start, end]);
      start = null;
    };
    for (const p of resample(track)) {
      if (this.near(p.x, p.y, NEW_ROAD_M)) close(p.d);
      else start ??= p.d;
    }
    close(trackLength(track));
    return out;
  }
}

/** 좌표 사이가 벌어져도 놓치지 않게 일정한 간격으로 다시 찍는다 */
function resample(track: Track): Track {
  const out: Track = track.slice(0, 1);
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1];
    const b = track[i];
    const n = Math.max(1, Math.ceil((b.d - a.d) / SAMPLE_M));
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, d: a.d + (b.d - a.d) * f });
    }
  }
  return out;
}

// ── 시간 배분 ───────────────────────────────────────────

export const SCENE = { title: 2, draw: 9, highlight: 2, outro: 2 } as const;
/** 주행(또는 하루)마다 적어도 이만큼은 그린다 */
export const MIN_UNIT_SECONDS = 0.25;
/** 이보다 많으면 날짜별로 묶는다 */
export const MAX_SINGLE_DRIVES = 24;

/** 기록이 적으면 하이라이트를 빼서 짧아진다 */
export const hasHighlight = (count: number) => count >= RECAP_MIN_DRIVES;
export const recapSeconds = (count: number) =>
  SCENE.title + SCENE.draw + (hasHighlight(count) ? SCENE.highlight : 0) + SCENE.outro;

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** 한 번에 그릴 단위. 날짜순 주행 번호의 묶음이다. */
export function groupDrives(drives: { startedAt: number }[]): number[][] {
  if (drives.length <= MAX_SINGLE_DRIVES) return drives.map((_, i) => [i]);
  const units: number[][] = [];
  drives.forEach((d, i) => {
    const last = units.at(-1);
    if (last && dayKey(drives[last[0]].startedAt) === dayKey(d.startedAt)) last.push(i);
    else units.push([i]);
  });
  return units;
}

/** 단위마다 최소 시간을 주고 남은 시간을 거리에 비례해 나눈다. [시작, 끝]은 그리기 시작부터의 초 */
export function unitTimes(distances: number[], total: number = SCENE.draw): [number, number][] {
  const n = distances.length;
  if (n === 0) return [];
  const min = Math.min(MIN_UNIT_SECONDS, total / n);
  const spare = total - min * n;
  const sum = distances.reduce((s, d) => s + d, 0);
  let at = 0;
  return distances.map((d) => {
    const start = at;
    at += min + spare * (sum > 0 ? d / sum : 1 / n);
    return [start, at];
  });
}

// ── 화면 범위 ───────────────────────────────────────────

export const ZOOM_RATIO = 3;

/**
 * 먼저 그린 주행들의 범위보다 화면이 3배 이상 커지는 단위. 여럿이면 가장 크게 커지는 곳.
 * 없으면 null이고 처음부터 전체 범위로 그린다.
 */
export function findZoom(boxes: (Box | null)[]): { unit: number; before: Box } | null {
  let seen: Box | null = null;
  let best: { unit: number; before: Box; ratio: number } | null = null;
  boxes.forEach((box, unit) => {
    const next = union(seen, box);
    if (seen && next) {
      // 거의 움직이지 않은 주행 뒤에 작은 주행이 와도 몇 배로 커진다. 화면에 보이는 최소 범위로 견준다.
      const ratio = spanOf(next) / Math.max(spanOf(seen), MIN_SPAN_M);
      if (ratio >= ZOOM_RATIO && (!best || ratio > best.ratio)) best = { unit, before: seen, ratio };
    }
    seen = next;
  });
  return best && { unit: (best as { unit: number }).unit, before: (best as { before: Box }).before };
}

/** 이보다 좁게 확대하지 않는다 */
export const MIN_SPAN_M = 1000;

export type View = { cx: number; cy: number; /** 1m가 차지하는 픽셀 */ scale: number };

export function fitView(box: Box, width: number, height: number): View {
  const scale = Math.min(
    width / Math.max(box.maxX - box.minX, 1),
    height / Math.max(box.maxY - box.minY, 1),
    Math.min(width, height) / MIN_SPAN_M
  );
  return { cx: (box.minX + box.maxX) / 2, cy: (box.minY + box.maxY) / 2, scale };
}

// ── 경로 조각 ───────────────────────────────────────────

/** 양 끝을 흐리는 길이. 짧은 주행도 가운데는 보이게 거리의 25%를 넘지 않는다. */
export const fadeLength = (length: number) => Math.min(200, length * 0.25);
/** 흐려지는 단계 수. 가장 바깥 단계는 아예 그리지 않는다. */
export const FADE_STEPS = 6;

export type Piece = { from: number; to: number; /** 1~FADE_STEPS. FADE_STEPS면 온전한 밝기 */ level: number; fresh: boolean };

/** 같은 밝기로 그릴 조각들. 양 끝으로 갈수록 투명해져 출발·도착 위치가 드러나지 않는다. */
export function pieces(length: number, newRoads: [number, number][]): Piece[] {
  const fade = fadeLength(length);
  if (fade <= 0) return [];
  const edges: { from: number; to: number; level: number }[] = [];
  for (let k = 1; k < FADE_STEPS; k++) edges.push({ from: (fade * k) / FADE_STEPS, to: (fade * (k + 1)) / FADE_STEPS, level: k });
  edges.push({ from: fade, to: length - fade, level: FADE_STEPS });
  for (let k = FADE_STEPS - 1; k >= 1; k--)
    edges.push({ from: length - (fade * (k + 1)) / FADE_STEPS, to: length - (fade * k) / FADE_STEPS, level: k });

  const out: Piece[] = [];
  for (const { from, to, level } of edges) {
    let at = from;
    const push = (end: number, fresh: boolean) => {
      if (end - at > 1e-6) out.push({ from: at, to: end, level, fresh });
      at = Math.max(at, end);
    };
    for (const [a, b] of newRoads) {
      if (b <= from || a >= to) continue;
      push(Math.max(from, a), false);
      push(Math.min(to, b), true);
    }
    push(to, false);
  }
  return out;
}

// ── 전체 계획 ───────────────────────────────────────────

export type RecapDrive = { startedAt: number; distanceM: number; movingMs: number; points: LatLon[] };

export type PlannedDrive = {
  startedAt: number;
  distanceM: number;
  /** 그리기 시작부터의 초 */
  start: number;
  end: number;
  length: number;
  pieces: (Piece & { points: XYPoint[] })[];
};

export type RecapPlan = {
  seconds: number;
  drives: PlannedDrive[];
  /** 가장 길었던 주행 번호. 하이라이트가 없으면 null */
  longest: number | null;
  /** 처음 화면 범위. 줌아웃이 있으면 full과 다르다. */
  startBox: Box;
  fullBox: Box;
  /** 줌아웃이 시작되는 시각(그리기 시작부터의 초) */
  zoomAt: number | null;
  totals: { distanceM: number; movingMs: number; count: number };
};

/** 그릴 수 있는 경로가 하나도 없으면 null */
export function planRecap(
  drives: RecapDrive[],
  project: (p: LatLon) => XYPoint,
  /** 기간 시작 전에 달린 길. 계획하면서 이번 기간의 길도 더해진다. 이전 기록이 없으면(첫 달) null이고 구분하지 않는다. */
  visited: VisitedRoads | null
): RecapPlan | null {
  const ordered = [...drives].sort((a, b) => a.startedAt - b.startedAt);
  const raw = ordered.map((d) => d.points.map(project));
  const driveBoxes = raw.map(boxOf);
  const units = groupDrives(ordered);
  const unitBoxes = units.map((ids) => ids.reduce<Box | null>((b, i) => union(b, driveBoxes[i]), null));
  const fullBox = unitBoxes.reduce<Box | null>(union, null);
  if (!fullBox) return null;
  const zoom = findZoom(unitBoxes);

  const times = unitTimes(units.map((ids) => ids.reduce((s, i) => s + ordered[i].distanceM, 0)));
  const planned: PlannedDrive[] = [];
  units.forEach((ids, u) => {
    const [start, end] = times[u];
    const sum = ids.reduce((s, i) => s + ordered[i].distanceM, 0);
    // 처음 보이는 화면에서 1픽셀보다 촘촘한 좌표는 그리지 않는다
    const box = zoom && u < zoom.unit ? zoom.before : fullBox;
    const step = Math.max(5, spanOf(box) / 1000);
    let at = start;
    for (const i of ids) {
      const d = ordered[i];
      const until = at + (end - start) * (sum > 0 ? d.distanceM / sum : 1 / ids.length);
      // 처음 간 길은 촘촘한 좌표로 찾고, 그릴 좌표만 솎는다. 길이가 달라지므로 비율로 옮긴다.
      const fine = toTrack(raw[i], 5);
      const track = toTrack(raw[i], step);
      const length = trackLength(track);
      const ratio = trackLength(fine) > 0 ? length / trackLength(fine) : 0;
      const fresh = (visited?.newStretches(fine) ?? []).map(([a, b]): [number, number] => [a * ratio, b * ratio]);
      // 같은 기간에 다시 간 길은 평소 밝기로 그린다
      visited?.add(fine);
      planned.push({
        startedAt: d.startedAt,
        distanceM: d.distanceM,
        start: at,
        end: until,
        length,
        pieces: pieces(length, fresh).map((p) => ({ ...p, points: sliceTrack(track, p.from, p.to) })),
      });
      at = until;
    }
  });

  const longest = planned.reduce((best, d, i) => (d.distanceM > planned[best].distanceM ? i : best), 0);
  return {
    seconds: recapSeconds(planned.length),
    drives: planned,
    longest: hasHighlight(planned.length) ? longest : null,
    startBox: zoom?.before ?? fullBox,
    fullBox,
    zoomAt: zoom ? times[zoom.unit][0] : null,
    totals: {
      distanceM: ordered.reduce((s, d) => s + d.distanceM, 0),
      movingMs: ordered.reduce((s, d) => s + d.movingMs, 0),
      count: ordered.length,
    },
  };
}

/** 그리기 t초까지 달린 거리. 마지막에는 총 거리와 정확히 같다. */
export function distanceAt(drives: Pick<PlannedDrive, 'start' | 'end' | 'distanceM'>[], t: number): number {
  return drives.reduce(
    (s, d) => s + d.distanceM * (t >= d.end ? 1 : t <= d.start ? 0 : (t - d.start) / (d.end - d.start)),
    0
  );
}

/** t초에 그리고 있는 주행 번호 */
export function driveAt(drives: Pick<PlannedDrive, 'start'>[], t: number): number {
  let at = 0;
  drives.forEach((d, i) => {
    if (d.start <= t) at = i;
  });
  return at;
}
