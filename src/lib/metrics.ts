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

/** 좌표를 하나씩 받아 누적한다. 실시간 화면과 최종 집계가 같은 계산을 쓴다. */
export class DriveAccumulator {
  /** 필터를 통과한 좌표 */
  readonly points: TrackPoint[] = [];
  private distanceM = 0;
  private movingMs = 0;
  private maxSpeed = 0;
  /** 마지막으로 거리에 반영한 지점. 정차 중 GPS 흔들림이 거리로 쌓이는 것을 막는다. */
  private anchor: TrackPoint | null = null;

  /** 좌표를 반영했으면 true, 걸러냈으면 false */
  add(p: TrackPoint): boolean {
    if (p.accuracy !== null && p.accuracy > MAX_ACCURACY_M) return false;

    const prev = this.points.at(-1);
    if (!prev || !this.anchor) {
      this.points.push(p);
      this.anchor = p;
      return true;
    }

    const dt = p.t - prev.t;
    if (dt <= 0) return false;
    const implied = haversineM(prev, p) / (dt / 1000);
    if (implied > MAX_PLAUSIBLE_SPEED) return false;

    // 기기가 속도를 모를 때 null 또는 음수(iOS)를 준다
    const speed = p.speed !== null && p.speed >= 0 ? p.speed : implied;
    const moving = speed >= MOVING_SPEED && implied >= MOVING_SPEED;
    const fromAnchor = haversineM(this.anchor, p);

    if (moving) {
      this.movingMs += dt;
      this.maxSpeed = Math.max(this.maxSpeed, speed);
    }
    if (moving || fromAnchor >= CREEP_DISTANCE_M) {
      this.distanceM += fromAnchor;
      this.anchor = p;
    }
    this.points.push({ ...p, speed });
    return true;
  }

  get stats(): DriveStats {
    return {
      distanceM: this.distanceM,
      movingMs: this.movingMs,
      maxSpeed: this.maxSpeed,
      avgSpeed: this.movingMs > 0 ? this.distanceM / (this.movingMs / 1000) : 0,
    };
  }
}

export function summarize(raw: TrackPoint[]): { stats: DriveStats; points: TrackPoint[] } {
  const acc = new DriveAccumulator();
  for (const p of raw) acc.add(p);
  return { stats: acc.stats, points: acc.points };
}
