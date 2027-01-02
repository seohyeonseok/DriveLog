/**
 * 월간 리캡 영상의 계산. 기간, 시간 배분, 처음 간 길, 경로 조각을 정한다.
 * React Native를 import하지 않아 테스트로 직접 실행한다. 카메라는 recapCamera.ts, 그리기는 recapVideo.ts에 있다.
 */
import { haversineM, type TrackPoint } from './metrics.ts';
import { boxOf, FPS, planCamera, spanOf, union, type Box, type Shot, type Trail, type View, type XYPoint } from './recapCamera.ts';

// ── 기간 ─────────────────────────────────────────────

export type RecapPeriod = 'lastMonth' | 'thisMonth';
/** 시작과 끝(끝은 포함하지 않음) */
export type Range = { start: number; end: number };

/** 이 횟수부터 홈에서 리캡을 권하고, 영상에 하이라이트를 넣는다 */
export const RECAP_MIN_DRIVES = 3;

/** 기간의 시작과 끝. 기기 시간대의 달력을 따른다. */
export function periodRange(period: RecapPeriod, now: Date): Range {
  const shift = period === 'lastMonth' ? -1 : 0;
  return {
    start: new Date(now.getFullYear(), now.getMonth() + shift, 1).getTime(),
    end: new Date(now.getFullYear(), now.getMonth() + shift + 1, 1).getTime(),
  };
}

export const inRange = <T extends { startedAt: number }>(drives: T[], { start, end }: Range) =>
  drives.filter((d) => d.startedAt >= start && d.startedAt < end);

/** 리캡을 만들 것. ids가 있으면 그 기록만, 없으면 기간의 모든 기록을 쓴다. */
export type RecapSource = { range: Range; ids: number[] | null };

/** 직접 고른 기록들. 기간은 첫 기록의 날부터 마지막 기록의 날까지다. 지워진 기록은 빼고, 하나도 없으면 null */
export function pickedSource(drives: { id: number; startedAt: number }[], ids: ReadonlySet<number>): RecapSource | null {
  const picked = drives.filter((d) => ids.has(d.id)).sort((a, b) => a.startedAt - b.startedAt);
  if (picked.length === 0) return null;
  return {
    range: dayRange(new Date(picked[0].startedAt), new Date(picked[picked.length - 1].startedAt)),
    ids: picked.map((d) => d.id),
  };
}

/** 이 횟수를 넘으면 홈에서 리캡을 한 번 안내한다 */
export const needsRecapGuide = (count: number) => count > RECAP_MIN_DRIVES;

/** 직접 고른 시작일부터 종료일까지. 두 날을 모두 포함한다. */
export function dayRange(first: Date, last: Date): Range {
  const day = (d: Date, add: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime();
  return { start: day(first, 0), end: day(last, 1) };
}

/** 달력에서 날짜를 누를 때. 시작일을 고른 뒤 그보다 뒤를 누르면 종료일이 되고, 다시 누르면 새로 고른다. */
export function pickDay(range: { first: Date; last: Date; open: boolean } | null, day: Date) {
  if (range?.open && day >= range.first) return { first: range.first, last: day, open: false };
  return { first: day, last: day, open: true };
}

/** 달력 한 달. 앞뒤 빈칸은 null이고 한 줄이 일요일부터 시작하는 7칸이다. */
export function monthGrid(year: number, month: number): (Date | null)[][] {
  const lead = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => {
    const d = i - lead + 1;
    return d >= 1 && d <= days ? new Date(year, month, d) : null;
  });
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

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

export type LatLon = Pick<TrackPoint, 'lat' | 'lon'>;
/** 경로를 미터 평면에 옮긴 것. d는 출발부터의 길이(m) */
export type Track = (XYPoint & { d: number })[];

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

/** 그 날이 든 주의 일요일. 달력 화면과 같은 기준이다. */
const weekKey = (t: number) => {
  const d = new Date(t);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime());
};

const GROUP_KEYS = {
  day: dayKey,
  week: weekKey,
  month: (t: number) => `${new Date(t).getFullYear()}-${new Date(t).getMonth()}`,
  year: (t: number) => `${new Date(t).getFullYear()}`,
};
export type GroupBy = 'drive' | keyof typeof GROUP_KEYS;

/**
 * 한 번에 그릴 단위. 날짜순 주행 번호의 묶음이다.
 * 단위마다 최소 시간을 줄 수 없으면 날짜, 주, 월, 연 순서로 더 크게 묶는다.
 */
export function groupDrives(drives: { startedAt: number }[]): { by: GroupBy; units: number[][] } {
  if (drives.length <= MAX_SINGLE_DRIVES) return { by: 'drive', units: drives.map((_, i) => [i]) };
  const group = (by: keyof typeof GROUP_KEYS) => {
    const key = GROUP_KEYS[by];
    const units: number[][] = [];
    drives.forEach((d, i) => {
      const last = units.at(-1);
      if (last && key(drives[last[0]].startedAt) === key(d.startedAt)) last.push(i);
      else units.push([i]);
    });
    return { by, units };
  };
  for (const by of ['day', 'week', 'month'] as const) {
    const grouped = group(by);
    if (grouped.units.length * MIN_UNIT_SECONDS <= SCENE.draw) return grouped;
  }
  return group('year');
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
  /** 함께 묶어 그리는 주행들의 첫날과 마지막 날 */
  unit: [number, number];
  distanceM: number;
  /** 그리기 시작부터의 초 */
  start: number;
  end: number;
  length: number;
  pieces: (Piece & { points: XYPoint[] })[];
};

export type RecapPlan = {
  /** 한 번에 그리는 단위. 그리는 동안의 날짜 표시가 이 단위를 따른다. */
  by: GroupBy;
  seconds: number;
  drives: PlannedDrive[];
  /** 가장 길었던 주행 번호. 하이라이트가 없으면 null */
  longest: number | null;
  /** 프레임마다의 화면 범위와 장면 목록 */
  views: View[];
  /** 프레임마다 그리고 있는 끝점. 양 끝의 흐려지는 구간에서는 null이라 출발·도착 위치가 드러나지 않는다. */
  tips: (XYPoint | null)[];
  shots: Shot[];
  totals: { distanceM: number; movingMs: number; count: number };
};

/** 그릴 수 있는 경로가 하나도 없으면 null */
export function planRecap(
  drives: RecapDrive[],
  project: (p: LatLon) => XYPoint,
  /** 먼저 달린 길. 계획하면서 이번 길도 더해진다. 리캡에 없는 이전 기록이 없으면(첫 달) null이고 구분하지 않는다. */
  visited: VisitedRoads | null,
  /** 고른 기록 사이에 달렸지만 고르지 않은 길. 날짜순이며, 그리지 않고 처음 간 길을 가릴 때만 쓴다. */
  skipped: { startedAt: number; track: Track }[] = []
): RecapPlan | null {
  const ordered = [...drives].sort((a, b) => a.startedAt - b.startedAt);
  const raw = ordered.map((d) => d.points.map(project));
  const driveBoxes = raw.map(boxOf);
  const { by, units } = groupDrives(ordered);
  const unitBoxes = units.map((ids) => ids.reduce<Box | null>((b, i) => union(b, driveBoxes[i]), null));
  const fullBox = unitBoxes.reduce<Box | null>(union, null);
  if (!fullBox) return null;

  const times = unitTimes(units.map((ids) => ids.reduce((s, i) => s + ordered[i].distanceM, 0)));
  const planned: PlannedDrive[] = [];
  let passed = 0;
  const trail: Trail = [];
  const tips: (XYPoint | null)[] = Array.from({ length: Math.round(recapSeconds(ordered.length) * FPS) + 1 }, () => null);
  units.forEach((ids, u) => {
    const [start, end] = times[u];
    const sum = ids.reduce((s, i) => s + ordered[i].distanceM, 0);
    // 가까이서 볼 때도 1~2픽셀보다 촘촘한 좌표는 그리지 않는다
    const step = Math.max(5, spanOf(unitBoxes[u] ?? fullBox) / 1000);
    let at = start;
    for (const i of ids) {
      const d = ordered[i];
      const until = at + (end - start) * (sum > 0 ? d.distanceM / sum : 1 / ids.length);
      // 처음 간 길은 촘촘한 좌표로 찾고, 그릴 좌표만 솎는다. 길이가 달라지므로 비율로 옮긴다.
      const fine = toTrack(raw[i], 5);
      const track = toTrack(raw[i], step);
      const length = trackLength(track);
      const ratio = trackLength(fine) > 0 ? length / trackLength(fine) : 0;
      while (passed < skipped.length && skipped[passed].startedAt < d.startedAt) visited?.add(skipped[passed++].track);
      const fresh = (visited?.newStretches(fine) ?? []).map(([a, b]): [number, number] => [a * ratio, b * ratio]);
      // 같은 기간에 다시 간 길은 평소 밝기로 그린다
      visited?.add(fine);
      planned.push({
        startedAt: d.startedAt,
        unit: [ordered[ids[0]].startedAt, ordered[ids[ids.length - 1]].startedAt],
        distanceM: d.distanceM,
        start: at,
        end: until,
        length,
        pieces: pieces(length, fresh).map((p) => ({ ...p, points: sliceTrack(track, p.from, p.to) })),
      });
      for (const p of track) trail.push({ x: p.x, y: p.y, t: SCENE.title + at + (length > 0 ? p.d / length : 0) * (until - at) });
      const edge = fadeLength(length);
      for (let k = Math.ceil((SCENE.title + at) * FPS); k < (SCENE.title + until) * FPS; k++) {
        const reached = (length * (k / FPS - SCENE.title - at)) / (until - at);
        if (reached > edge && reached < length - edge) tips[k] = sliceTrack(track, reached, length)[0] ?? null;
      }
      at = until;
    }
  });

  const longest = planned.reduce((best, d, i) => (d.distanceM > planned[best].distanceM ? i : best), 0);
  const highlight = hasHighlight(planned.length);
  const seconds = recapSeconds(planned.length);
  const camera = planCamera({
    units: units.map((_, u) => ({ start: SCENE.title + times[u][0], end: SCENE.title + times[u][1], box: unitBoxes[u] ?? fullBox })),
    trail,
    longest: highlight ? driveBoxes[longest] : null,
    full: fullBox,
    drawStart: SCENE.title,
    drawEnd: SCENE.title + SCENE.draw,
    outroStart: seconds - SCENE.outro,
    seconds,
  });
  return {
    seconds,
    drives: planned,
    by,
    longest: highlight ? longest : null,
    ...camera,
    tips,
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
