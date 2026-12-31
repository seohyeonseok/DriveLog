/** 경로와 속도 데이터를 화면 좌표로 바꾸는 순수 함수 모음 */
import type { TrackPoint } from './metrics';

export type RoutePoint = { lat: number; lon: number; speed: number };
export type XY = { x: number; y: number; speed: number };

/** 양 끝점을 유지하면서 최대 max개로 고르게 솎아낸다 */
export function downsample<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  const step = (items.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => items[Math.round(i * step)]);
}

/** max개로 솎되 구간마다 가장 빠른 좌표를 남겨, 그래프의 최고점이 최고 속도와 같게 한다 */
export function downsamplePeaks(points: TrackPoint[], max: number): TrackPoint[] {
  if (points.length <= max) return points;
  const inner = points.slice(1, -1);
  const n = max - 2;
  const peaks = Array.from({ length: n }, (_, i) =>
    inner
      .slice(Math.floor((i * inner.length) / n), Math.floor(((i + 1) * inner.length) / n))
      .reduce((a, b) => ((b.speed ?? 0) > (a.speed ?? 0) ? b : a))
  );
  return [points[0], ...peaks, points[points.length - 1]];
}

export function toRoute(points: TrackPoint[], max = 300): RoutePoint[] {
  return downsample(points, max).map((p) => ({ lat: p.lat, lon: p.lon, speed: p.speed ?? 0 }));
}

/** 기록 중 지도용 경로. 화면에 크게 보이는 최근 구간은 솎아내지 않는다. */
export function toTrail(points: TrackPoint[], recent = 300, older = 300): RoutePoint[] {
  const split = Math.max(0, points.length - recent);
  return [...toRoute(points.slice(0, split), older), ...toRoute(points.slice(split), recent)];
}

/** 화면에 그렸을 때의 가로/세로. 1보다 작으면 세로로 긴 경로다. 거의 움직이지 않았으면 1 */
export function routeAspect(route: RoutePoint[]): number {
  if (route.length < 2) return 1;
  const box = projectRoute(route, 1000, 1000, 0);
  const size = (v: number[]) => v.reduce((m, x) => Math.max(m, x), -Infinity) - v.reduce((m, x) => Math.min(m, x), Infinity);
  const w = size(box.map((p) => p.x));
  const h = size(box.map((p) => p.y));
  return w > 0 && h > 0 ? w / h : w > 0 ? Infinity : h > 0 ? 0 : 1;
}

/** 경로 비율을 유지하며 width×height 안에 가운데 맞춤한다. 위쪽이 북쪽. */
export function projectRoute(
  route: RoutePoint[],
  width: number,
  height: number,
  padding: number
): XY[] {
  if (route.length === 0) return [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of route) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  // 경도 1도의 실제 길이는 위도에 따라 줄어든다
  const lonScale = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const w = (maxLon - minLon) * lonScale;
  const h = maxLat - minLat;
  const scale = Math.min(
    w > 0 ? (width - padding * 2) / w : Infinity,
    h > 0 ? (height - padding * 2) / h : Infinity
  );
  const s = Number.isFinite(scale) ? scale : 0;
  const offsetX = (width - w * s) / 2;
  const offsetY = (height - h * s) / 2;
  return route.map((p) => ({
    x: offsetX + (p.lon - minLon) * lonScale * s,
    y: offsetY + (maxLat - p.lat) * s,
    speed: p.speed,
  }));
}

export const toPath = (pts: { x: number; y: number }[]) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

/** 경로 전체가 여유 있게 들어오는 지도 영역 */
export function routeRegion(route: RoutePoint[]) {
  const lats = route.map((p) => p.lat);
  const lons = route.map((p) => p.lon);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLon, maxLon] = [Math.min(...lons), Math.max(...lons)];
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    // 아주 짧은 경로에서 지나치게 확대되지 않도록 하한을 둔다
    latitudeDelta: Math.max((maxLat - minLat) * 1.3, 0.005),
    longitudeDelta: Math.max((maxLon - minLon) * 1.3, 0.005),
  };
}

/** 속도 구간별로 이어진 선을 묶는다. 구간마다 앞 선의 끝점에서 시작해 끊김이 없다. */
export function speedSegments<T extends { speed: number }>(pts: T[], maxSpeed: number, steps: number) {
  const out: { step: number; pts: T[] }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const ratio = maxSpeed > 0 ? pts[i].speed / maxSpeed : 0;
    const step = Math.max(0, Math.min(steps - 1, Math.floor(ratio * steps)));
    const last = out.at(-1);
    if (last?.step === step) last.pts.push(pts[i]);
    else out.push({ step, pts: [pts[i - 1], pts[i]] });
  }
  return out;
}

/** 경로를 n칸으로 나눈 칸별 평균 속도. 가장 빠른 칸이 1이다. */
export function speedProfile(route: RoutePoint[], n: number): number[] {
  if (route.length === 0) return [];
  const means = Array.from({ length: n }, (_, i) => {
    const from = Math.min(route.length - 1, Math.floor((i * route.length) / n));
    const part = route.slice(from, Math.max(from + 1, Math.floor(((i + 1) * route.length) / n)));
    return part.reduce((s, p) => s + p.speed, 0) / part.length;
  });
  const max = Math.max(...means);
  return means.map((v) => (max > 0 ? v / max : 0));
}

/**
 * 옅은 지도 위에 RouteView 경로선을 겹쳐도 도로와 어긋나지 않게,
 * projectRoute와 같은 맞춤(여백·가운데 정렬)으로 지도 영역을 계산한다.
 */
export function routeMapRegion(route: RoutePoint[], width: number, height: number, padding: number) {
  const lats = route.map((p) => p.lat);
  const lons = route.map((p) => p.lon);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLon, maxLon] = [Math.min(...lons), Math.max(...lons)];
  const centerLat = (minLat + maxLat) / 2;
  const lonScale = Math.max(0.2, Math.cos((centerLat * Math.PI) / 180));
  const w = (maxLon - minLon) * lonScale;
  const h = maxLat - minLat;
  const scale = Math.min(
    w > 0 ? (width - padding * 2) / w : Infinity,
    h > 0 ? (height - padding * 2) / h : Infinity
  );
  // 아주 짧은 경로에서 지나치게 확대되지 않도록 하한을 둔다
  const s = Number.isFinite(scale) && scale > 0 ? Math.min(scale, height / 0.005) : height / 0.005;
  return {
    latitude: centerLat,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: height / s,
    longitudeDelta: width / (s * lonScale),
  };
}

/** 지도 아래쪽에 저작권 표시 자리(footer)를 덧붙인 영역. 경로는 위쪽 height 안에 그대로 놓인다. */
export function withMapFooter<T extends { latitude: number; latitudeDelta: number }>(region: T, height: number, footer: number): T {
  const extra = (region.latitudeDelta * footer) / height;
  return { ...region, latitude: region.latitude - extra / 2, latitudeDelta: region.latitudeDelta + extra };
}
