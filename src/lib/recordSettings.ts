/** 기록 화면 아래 지표와 경로 색. 화면 없이 테스트할 수 있게 순수 함수만 둔다. */

export const RECORD_METRICS = ['distance', 'elapsed', 'driving', 'avg', 'stopped'] as const;
export type RecordMetricKey = (typeof RECORD_METRICS)[number];

export const ROUTE_COLORS = {
  orange: { line: '#FF8A3D', glow: 'rgba(255, 138, 61, 0.32)' },
  cream: { line: '#FFF4E2', glow: 'rgba(255, 244, 226, 0.35)' },
  sky: { line: '#5EC8F2', glow: 'rgba(94, 200, 242, 0.35)' },
  mint: { line: '#4ADE9E', glow: 'rgba(74, 222, 158, 0.35)' },
  rose: { line: '#FB7185', glow: 'rgba(251, 113, 133, 0.35)' },
  violet: { line: '#A78BFA', glow: 'rgba(167, 139, 250, 0.38)' },
} as const;
export type RouteColorKey = keyof typeof ROUTE_COLORS;

export type RecordSettings = {
  /** 아래 카드에 왼쪽부터 놓이는 지표 3개 */
  metrics: [RecordMetricKey, RecordMetricKey, RecordMetricKey];
  routeColor: RouteColorKey;
};

export const DEFAULT_RECORD_SETTINGS: RecordSettings = {
  metrics: ['distance', 'elapsed', 'avg'],
  routeColor: 'orange',
};

const isMetric = (v: unknown): v is RecordMetricKey =>
  typeof v === 'string' && (RECORD_METRICS as readonly string[]).includes(v);
const isColor = (v: unknown): v is RouteColorKey =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(ROUTE_COLORS, v);

/** 저장된 값이 깨졌거나 옛 버전이어도 기본값으로 안전하게 되돌린다. */
export function parseRecordSettings(raw: string | null | undefined): RecordSettings {
  if (!raw) return DEFAULT_RECORD_SETTINGS;
  try {
    const data = JSON.parse(raw) as { metrics?: unknown; routeColor?: unknown };
    const picked = Array.isArray(data.metrics) ? data.metrics.filter(isMetric) : [];
    const unique = [...new Set(picked)];
    for (const fallback of DEFAULT_RECORD_SETTINGS.metrics) {
      if (unique.length >= 3) break;
      if (!unique.includes(fallback)) unique.push(fallback);
    }
    return {
      metrics: unique.slice(0, 3) as RecordSettings['metrics'],
      routeColor: isColor(data.routeColor) ? data.routeColor : DEFAULT_RECORD_SETTINGS.routeColor,
    };
  } catch {
    return DEFAULT_RECORD_SETTINGS;
  }
}

export const serializeRecordSettings = (settings: RecordSettings) => JSON.stringify(settings);

/**
 * 항상 3개를 유지한다. 새 지표를 고르면 가장 먼저 고른 것이 빠지고,
 * 이미 고른 지표를 다시 누르면 맨 뒤로 옮겨 순서를 바꾼다.
 */
export function toggleRecordMetric(
  metrics: RecordSettings['metrics'],
  key: RecordMetricKey
): RecordSettings['metrics'] {
  const next = metrics.includes(key)
    ? [...metrics.filter((m) => m !== key), key]
    : [...metrics.slice(1), key];
  return next as RecordSettings['metrics'];
}
