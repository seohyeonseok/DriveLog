/** GPS 원시 좌표 → 주행 지표. 플랫폼 의존성이 없는 순수 로직이다. */

export type TrackPoint = {
  /** epoch ms */
  t: number;
  lat: number;
  lon: number;
  /** m/s. 기기가 속도를 주지 않으면 null */
  speed: number | null;
  /** 수평 오차 반경(m) */
  accuracy: number | null;
  /** 해발고도(m) */
  altitude: number | null;
};

export type DriveStats = {
  distanceM: number;
  /** 정차 시간을 제외한 시간 */
  movingMs: number;
  /** m/s */
  maxSpeed: number;
  /** 이동 시간 기준 평균 속도, m/s */
  avgSpeed: number;
};

/** 오차가 이보다 큰 좌표는 버린다 */
const MAX_ACCURACY_M = 50;
/** 이보다 빠른 이동(360km/h)은 GPS 튐으로 본다 */
const MAX_PLAUSIBLE_SPEED = 100;
/** 이보다 느리면 정차로 본다 */
const MOVING_SPEED = 1;
/** 서행 중 누락을 막기 위해, 정차 판정이어도 이만큼 멀어지면 거리에 더한다 */
const CREEP_DISTANCE_M = 25;

const EARTH_RADIUS_M = 6371008.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** 기기가 속도를 모를 때 null 또는 음수(iOS)를 준다 */
const hasSpeed = (p: TrackPoint): p is TrackPoint & { speed: number } => p.speed !== null && p.speed >= 0;

type LatLon = Pick<TrackPoint, 'lat' | 'lon'>;

export function haversineM(a: LatLon, b: LatLon): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 이만큼 떨어진 지점과 비교해야 GPS 오차에 방향이 흔들리지 않는다 */
const HEADING_BASE_M = 15;

/** 최근 진행 방향(북쪽 0, 시계 방향 도). 충분히 움직이지 않았으면 null */
export function travelHeading(points: LatLon[]): number | null {
  const last = points.at(-1);
  if (!last) return null;
  const from = points.findLast((p) => haversineM(p, last) >= HEADING_BASE_M);
  if (!from) return null;
  return headingBetween(from, last);
}

/** 두 지점을 잇는 방향(북쪽 0, 시계 방향 도) */
export function headingBetween(from: LatLon, to: LatLon): number {
  const dLon = rad(to.lon - from.lon);
  const y = Math.sin(dLon) * Math.cos(rad(to.lat));
  const x =
    Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) -
    Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** 앞뒤 값들의 중앙값과 이만큼(약 29km/h) 넘게 다르면 속도가 튄 것으로 본다 */
const SPIKE_SPEED = 8;
/** 그러면서 바로 옆 좌표와 이보다 급하게(약 1g, m/s²) 달라져야 한다. 급가속 뒤 급제동한 진짜 최고점은 남긴다. */
const SPIKE_ACCEL = 10;

/** 실시간 화면에 필요한 누적값. 최고 속도는 앞뒤를 봐야 튄 값을 가릴 수 있어 summarize에서 구한다. */
export type LiveStats = Omit<DriveStats, 'maxSpeed'>;

/** 좌표를 하나씩 받아 누적한다. 실시간 화면과 최종 집계가 같은 계산을 쓴다. */
export class DriveAccumulator {
  /** 필터를 통과한 좌표 */
  readonly points: TrackPoint[] = [];
  /** points와 같은 순서. 기기가 잰 속도면 true, 이동 거리로 추정했으면 false */
  readonly measured: boolean[] = [];
  private distanceM = 0;
  private movingMs = 0;
  /** 마지막으로 거리에 반영한 지점. 정차 중 GPS 흔들림이 거리로 쌓이는 것을 막는다. */
  private anchor: TrackPoint | null = null;

  /** 좌표를 반영했으면 true, 걸러냈으면 false */
  add(p: TrackPoint): boolean {
    if (p.accuracy !== null && p.accuracy > MAX_ACCURACY_M) return false;

    const prev = this.points.at(-1);
    if (!prev || !this.anchor) {
      this.points.push(p);
      this.measured.push(hasSpeed(p));
      this.anchor = p;
      return true;
    }

    const dt = p.t - prev.t;
    if (dt <= 0) return false;
    const implied = haversineM(prev, p) / (dt / 1000);
    if (implied > MAX_PLAUSIBLE_SPEED) return false;

    const speed = hasSpeed(p) ? p.speed : implied;
    const moving = speed >= MOVING_SPEED && implied >= MOVING_SPEED;
    const fromAnchor = haversineM(this.anchor, p);

    if (moving) this.movingMs += dt;
    if (moving || fromAnchor >= CREEP_DISTANCE_M) {
      this.distanceM += fromAnchor;
      this.anchor = p;
    }
    this.points.push({ ...p, speed });
    this.measured.push(hasSpeed(p));
    return true;
  }

  get stats(): LiveStats {
    return {
      distanceM: this.distanceM,
      movingMs: this.movingMs,
      avgSpeed: this.movingMs > 0 ? this.distanceM / (this.movingMs / 1000) : 0,
    };
  }
}

/**
 * GPS가 튄 속도를 바로잡는다. 최고 속도와 그래프, 지표, 지도 색이 모두 이 값을 쓴다.
 * 위치가 튀면 이동 거리로 추정한 속도가 크게 부풀기 때문에, 기기가 잰 값이 충분하면 추정값은 쓰지 않는다.
 */
function cleanSpeeds(points: TrackPoint[], measured: boolean[]): number[] {
  const raw = points.map((p) => Math.max(0, p.speed ?? 0));
  const known = raw.flatMap((_, i) => (measured[i] ? [i] : []));
  if (known.length * 2 >= raw.length && known.length > 0) {
    let k = 0;
    for (let i = 0; i < raw.length; i++) {
      while (k < known.length && known[k] < i) k++;
      if (measured[i]) continue;
      // 앞뒤로 기기가 잰 값 사이를 시간에 비례해 채운다
      const a = known[Math.max(0, k - 1)];
      const b = known[Math.min(known.length - 1, k)];
      const f = a < i && i < b ? (points[i].t - points[a].t) / (points[b].t - points[a].t) : a < i ? 0 : 1;
      raw[i] = raw[a] + (raw[b] - raw[a]) * f;
    }
  }
  return raw.map((v, i) => {
    const near = raw.slice(Math.max(0, i - 2), i + 3).sort((x, y) => x - y);
    const median = near[Math.floor(near.length / 2)];
    const jumped = [i - 1, i + 1].some(
      (j) =>
        j in raw && Math.abs(v - raw[j]) > (SPIKE_ACCEL * Math.abs(points[i].t - points[j].t)) / 1000
    );
    return jumped && Math.abs(v - median) > SPIKE_SPEED ? median : v;
  });
}

export function summarize(raw: TrackPoint[]): { stats: DriveStats; points: TrackPoint[] } {
  const acc = new DriveAccumulator();
  for (const p of raw) acc.add(p);
  const speeds = cleanSpeeds(acc.points, acc.measured);
  return {
    stats: { ...acc.stats, maxSpeed: speeds.reduce((m, v) => Math.max(m, v), 0) },
    points: acc.points.map((p, i) => ({ ...p, speed: speeds[i] })),
  };
}
