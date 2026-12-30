import type { Drive } from './db';
import { formatDuration, type Formatter } from './format';
import type { Localized, TranslationKey } from './i18n';
import { SPLIT_DISTANCE, SPRINT_SPEED, type DriveInsights } from './insights';

type Shown = { value: string; unit?: string };
type Metric = {
  label: TranslationKey;
  labelParams?: (fmt: Formatter) => Record<string, string>;
  /** 이 주행에서 잴 수 없었으면 null */
  value: (d: Drive, i: DriveInsights, fmt: Formatter) => Shown | null;
};

const text = ({ value, unit }: Shown) => (unit ? `${value} ${unit}` : value);
const g = (v: number | null, fmt: Formatter) => (v === null ? null : { value: fmt.decimal(v, 2), unit: 'g' });

/** 모든 주행에 있는 기본 지표 */
const BASIC = {
  distance: { label: 'metric.distance', value: (d, _, fmt) => fmt.distance(d.distanceM) },
  time: { label: 'metric.drivingTime', value: (d) => ({ value: formatDuration(d.movingMs) }) },
  avg: { label: 'metric.avgSpeed', value: (d, _, fmt) => fmt.speed(d.avgSpeed) },
  max: { label: 'metric.maxSpeed', value: (d, _, fmt) => fmt.speed(d.maxSpeed) },
} satisfies Record<string, Metric>;

/** GPS로 계산한 드라이빙 지표 */
const DRIVING = {
  sprint: {
    label: 'metric.sprint',
    labelParams: (fmt) => ({ speed: text(fmt.speed(SPRINT_SPEED[fmt.units])) }),
    value: (_, i, fmt) =>
      i.sprintMs === null ? null : { value: fmt.decimal(i.sprintMs / 1000, 1), unit: 's' },
  },
  accelG: { label: 'metric.accelG', value: (_, i, fmt) => g(i.accelG, fmt) },
  brakeG: { label: 'metric.brakeG', value: (_, i, fmt) => g(i.brakeG, fmt) },
  cornerG: { label: 'metric.cornerG', value: (_, i, fmt) => g(i.cornerG, fmt) },
  corners: { label: 'metric.corners', value: (_, i, fmt) => ({ value: fmt.decimal(i.corners, 0) }) },
  bestSplit: {
    label: 'metric.bestSplit',
    labelParams: (fmt) => ({ distance: text(fmt.wholeDistance(SPLIT_DISTANCE[fmt.units])) }),
    value: (_, i, fmt) => (i.bestSplit === null ? null : fmt.speed(i.bestSplit)),
  },
  nonstop: { label: 'metric.nonstop', value: (_, i, fmt) => fmt.distance(i.nonstopM) },
  stops: { label: 'metric.stops', value: (_, i, fmt) => ({ value: fmt.decimal(i.stops, 0) }) },
  climb: { label: 'metric.climb', value: (_, i, fmt) => (i.climbM === null ? null : fmt.height(i.climbM)) },
  elevation: {
    label: 'metric.elevationRange',
    value: (_, i, fmt) => (i.elevationRangeM === null ? null : fmt.height(i.elevationRangeM)),
  },
} satisfies Record<string, Metric>;

const METRICS = { ...BASIC, ...DRIVING };
export type MetricKey = keyof typeof METRICS;
export type MetricItem = Shown & { key: MetricKey; label: string };

const toItems = (keys: MetricKey[], d: Drive, i: DriveInsights, { t, fmt }: Localized): MetricItem[] =>
  keys.flatMap((key) => {
    const m: Metric = METRICS[key];
    const shown = m.value(d, i, fmt);
    return shown ? [{ key, label: t(m.label, m.labelParams?.(fmt)), ...shown }] : [];
  });

/** 이 주행에서 보여줄 수 있는 지표 전부 */
export const allMetrics = (d: Drive, i: DriveInsights, l: Localized) =>
  toItems(Object.keys(METRICS) as MetricKey[], d, i, l);

export const drivingMetrics = (d: Drive, i: DriveInsights, l: Localized) =>
  toItems(Object.keys(DRIVING) as MetricKey[], d, i, l);
