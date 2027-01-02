/** 언어·지역에 맞는 숫자, 단위, 날짜 표시. 번역 문구는 src/locales에 있다. */

import { formatTag, latinDigits } from './locale.ts';

export type Units = 'metric' | 'imperial';

export type FormatOptions = {
  /** BCP 47 태그. 예: ko-KR */
  locale: string;
  units: Units;
  /** null이면 해당 지역의 관례를 따른다 */
  uses24hourClock: boolean | null;
};

const METERS_PER_UNIT = { metric: 1000, imperial: 1609.344 };
const DISTANCE_UNIT = { metric: 'km', imperial: 'mi' };
const HEIGHT_UNIT = { metric: 'm', imperial: 'ft' };
const METERS_PER_HEIGHT_UNIT = { metric: 1, imperial: 0.3048 };
const SPEED_UNIT = { metric: 'km/h', imperial: 'mph' };

/** 1:05:09 또는 5:09 */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function createFormatter({ locale: tag, units, uses24hourClock }: FormatOptions) {
  const locale = formatTag(tag);
  const oneDecimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  });
  const time = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    ...(uses24hourClock === null ? {} : { hourCycle: uses24hourClock ? 'h23' : 'h12' }),
  });
  const month = new Intl.DateTimeFormat(locale, { month: 'long' });
  const monthYear = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' });
  const monthDay = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });

  const yearMonthDay = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  const year = new Intl.DateTimeFormat(locale, { year: 'numeric' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });

  /** m/s → 표시 단위의 속도 */
  const speedValue = (mps: number) => (mps * 3600) / METERS_PER_UNIT[units];

  return {
    units,
    decimal: (v: number, digits: number) =>
      latinDigits(
        new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)
      ),
    /** 1 km, 1 mi처럼 딱 떨어지는 거리 */
    wholeDistance: (m: number) => ({
      value: latinDigits(integer.format(m / METERS_PER_UNIT[units])),
      unit: DISTANCE_UNIT[units],
    }),
    height: (m: number) => ({
      value: latinDigits(integer.format(m / METERS_PER_HEIGHT_UNIT[units])),
      unit: HEIGHT_UNIT[units],
    }),
    distance: (m: number) => {
      const v = m / METERS_PER_UNIT[units];
      return { value: latinDigits((v < 100 ? oneDecimal : integer).format(v)), unit: DISTANCE_UNIT[units] };
    },
    speed: (mps: number) => ({ value: latinDigits(integer.format(speedValue(mps))), unit: SPEED_UNIT[units] }),
    speedValue,
    date: (t: number) => latinDigits(date.format(t)),
    time: (t: number) => latinDigits(time.format(t)),
    month: (t: number) => latinDigits(month.format(t)),
    /** 2027년 1월 */
    monthYear: (t: number) => latinDigits(monthYear.format(t)),
    /** 1월 5일 */
    monthDay: (t: number) => latinDigits(monthDay.format(t)),
    /** 2026년 */
    year: (t: number) => latinDigits(year.format(t)),
    /** 2026년 12월 5일 */
    yearMonthDay: (t: number) => latinDigits(yearMonthDay.format(t)),
    /** 일요일부터 토요일까지의 짧은 이름 */
    weekdays: () => Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2027, 0, 3 + i).getTime())),
  };
}

export type Formatter = ReturnType<typeof createFormatter>;

export type DayPeriod = 'lateNight' | 'morning' | 'afternoon' | 'evening' | 'night';

export function dayPeriod(t: number): DayPeriod {
  const h = new Date(t).getHours();
  if (h < 5) return 'lateNight';
  if (h < 11) return 'morning';
  if (h < 17) return 'afternoon';
  if (h < 21) return 'evening';
  return 'night';
}
