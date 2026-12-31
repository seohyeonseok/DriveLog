/**
 * 공유 카드 자유 배치(금손 모드)의 요소 배치 계산.
 * React Native를 import하지 않아 테스트로 직접 실행한다.
 * 위치는 카드 전체에 대한 중심점 비율(0~1)이라 비율을 바꿔도 구도가 유지된다.
 */

/** title·route·brand 또는 metric:<지표 키> */
export type FreeElementId = string;

export const ELEMENT_COLORS = {
  white: '#FFFFFF',
  black: '#14100C',
  cream: '#FFF4E2',
  orange: '#FF8A3D',
  sky: '#5EC8F2',
} as const;
export type ElementColorKey = keyof typeof ELEMENT_COLORS;

export const ELEMENT_FONTS = ['sans', 'serif', 'thin', 'heavy'] as const;
export type ElementFontKey = (typeof ELEMENT_FONTS)[number];

export type ElementAlign = 'left' | 'center' | 'right';

export type FreeElement = {
  /** 중심점 x (카드 폭 비율) */
  x: number;
  /** 중심점 y (카드 높이 비율) */
  y: number;
  scale: number;
  color: ElementColorKey;
  font: ElementFontKey;
  align: ElementAlign;
  opacity: number;
  hidden: boolean;
};

/** 경로 표시 방식. 기본은 경로만이고, 옅은 지도는 사용자가 켤 때만 나온다. */
export const ROUTE_STYLES = ['line', 'map', 'off'] as const;
export type RouteStyle = (typeof ROUTE_STYLES)[number];

export type FreeTemplate = { elements: Record<FreeElementId, FreeElement>; routeStyle?: RouteStyle };

export const MIN_SCALE = 0.6;
export const MAX_SCALE = 1.8;
export const MIN_OPACITY = 0.3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const clampScale = (scale: number) => clamp(scale, MIN_SCALE, MAX_SCALE);
export const clampOpacity = (opacity: number) => clamp(opacity, MIN_OPACITY, 1);

/** 요소가 카드 밖으로 완전히 나가지 않게 중심점을 가둔다 */
export const clampPosition = (x: number, y: number) => ({
  x: clamp(x, 0.04, 0.96),
  y: clamp(y, 0.03, 0.97),
});

/** 스냅 가이드가 서는 자리: 가운데와 양쪽 여백 */
export const SNAP_X = [0.08, 0.5, 0.92] as const;
export const SNAP_Y = [0.08, 0.5, 0.92] as const;
export const SNAP_THRESHOLD = 0.02;

export type SnapResult = { x: number; y: number; guideX: number | null; guideY: number | null };

/** 가운데·여백 근처로 끌면 자석처럼 붙고 가이드 위치를 알려준다 */
export function snapPosition(x: number, y: number, threshold = SNAP_THRESHOLD): SnapResult {
  const snap = (v: number, lines: readonly number[]) => {
    const line = lines.find((l) => Math.abs(v - l) <= threshold);
    return line === undefined ? { value: v, guide: null } : { value: line, guide: line };
  };
  const sx = snap(x, SNAP_X);
  const sy = snap(y, SNAP_Y);
  const clamped = clampPosition(sx.value, sy.value);
  return { ...clamped, guideX: sx.guide, guideY: sy.guide };
}

const element = (partial: Partial<FreeElement> & Pick<FreeElement, 'x' | 'y'>): FreeElement => ({
  scale: 1,
  color: 'white',
  font: 'sans',
  align: 'center',
  opacity: 1,
  hidden: false,
  ...partial,
});

export const metricElementId = (key: string) => `metric:${key}`;

/**
 * 프리셋 감성에서 자유 배치로 넘어올 때의 시작 배치.
 * 센터 스택처럼 가운데에 쌓는 배치가 기본이다.
 */
export function seedFreeTemplate(
  preset: 'centerStack' | 'bottomBar' | 'editorial' | 'stack',
  metricKeys: string[]
): FreeTemplate {
  const elements: Record<FreeElementId, FreeElement> = {
    title: element({ x: 0.5, y: 0.08, scale: 0.9 }),
    route: element({ x: 0.5, y: 0.78, color: 'orange' }),
    brand: element({ x: 0.5, y: 0.94, scale: 0.9 }),
  };
  if (preset === 'bottomBar') {
    elements.title = element({ x: 0.24, y: 0.08, align: 'left', scale: 0.9 });
    elements.brand = element({ x: 0.84, y: 0.08, align: 'right' });
    elements.route = element({ x: 0.5, y: 0.55, color: 'orange', hidden: true });
    const shown = metricKeys.slice(0, 4);
    shown.forEach((key, i) => {
      elements[metricElementId(key)] = element({
        x: shown.length === 1 ? 0.5 : 0.16 + (0.68 * i) / (shown.length - 1),
        y: 0.9,
        font: 'heavy',
      });
    });
  } else if (preset === 'editorial') {
    elements.title = element({ x: 0.3, y: 0.08, align: 'left', color: 'black', scale: 0.9 });
    elements.brand = element({ x: 0.16, y: 0.94, align: 'left', color: 'black', scale: 0.9 });
    elements.route = element({ x: 0.72, y: 0.82, color: 'orange', hidden: true });
    metricKeys.forEach((key, i) => {
      elements[metricElementId(key)] =
        i === 0
          ? element({ x: 0.34, y: 0.3, align: 'left', color: 'black', font: 'heavy', scale: 1.7 })
          : element({
              x: 0.2 + ((i - 1) % 3) * 0.27,
              y: 0.48 + Math.floor((i - 1) / 3) * 0.14,
              align: 'left',
              color: 'black',
              scale: 0.8,
            });
    });
  } else {
    // 센터 스택: 지표는 가운데에 쌓고 경로는 그 아래, 브랜드는 맨 아래
    const shown = metricKeys.slice(0, 5);
    const top = shown.length <= 3 ? 0.3 : 0.22;
    const step = shown.length <= 3 ? 0.16 : 0.12;
    shown.forEach((key, i) => {
      elements[metricElementId(key)] = element({ x: 0.5, y: top + step * i });
    });
    elements.route = element({ x: 0.5, y: Math.min(0.84, top + step * shown.length + 0.04), color: 'orange' });
    metricKeys.slice(5).forEach((key, i) => {
      elements[metricElementId(key)] = element({ x: 0.5, y: 0.88 + i * 0.05, scale: 0.8 });
    });
  }
  return { elements };
}

export const defaultFreeTemplate = (metricKeys: string[]) => seedFreeTemplate('centerStack', metricKeys);

/** 지금 지표 목록에 없는 요소는 남겨 두고, 새로 생긴 지표는 기본 자리로 채운다 */
export function ensureElements(template: FreeTemplate, metricKeys: string[]): FreeTemplate {
  const fallback = defaultFreeTemplate(metricKeys).elements;
  const elements = { ...template.elements };
  for (const id of ['title', 'route', 'brand', ...metricKeys.map(metricElementId)]) {
    elements[id] ??= fallback[id];
  }
  return { elements };
}

export function updateElement(
  template: FreeTemplate,
  id: FreeElementId,
  patch: Partial<FreeElement>
): FreeTemplate {
  const current = template.elements[id];
  if (!current) return template;
  const next = { ...current, ...patch };
  const { x, y } = clampPosition(next.x, next.y);
  return {
    elements: {
      ...template.elements,
      [id]: { ...next, x, y, scale: clampScale(next.scale), opacity: clampOpacity(next.opacity) },
    },
  };
}

const isColor = (v: unknown): v is ElementColorKey =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(ELEMENT_COLORS, v);
const isFont = (v: unknown): v is ElementFontKey =>
  typeof v === 'string' && (ELEMENT_FONTS as readonly string[]).includes(v);
const isAlign = (v: unknown): v is ElementAlign => v === 'left' || v === 'center' || v === 'right';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseElement(raw: unknown): FreeElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  if (!isNumber(e.x) || !isNumber(e.y)) return null;
  const { x, y } = clampPosition(e.x, e.y);
  return {
    x,
    y,
    scale: clampScale(isNumber(e.scale) ? e.scale : 1),
    color: isColor(e.color) ? e.color : 'white',
    font: isFont(e.font) ? e.font : 'sans',
    align: isAlign(e.align) ? e.align : 'center',
    opacity: clampOpacity(isNumber(e.opacity) ? e.opacity : 1),
    hidden: e.hidden === true,
  };
}

/** 저장된 내 템플릿. 깨졌으면 null이라 기본 배치로 시작한다. */
export function parseFreeTemplate(raw: string | null | undefined): FreeTemplate | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { elements?: unknown; routeStyle?: unknown };
    if (!data.elements || typeof data.elements !== 'object') return null;
    const elements: Record<FreeElementId, FreeElement> = {};
    for (const [id, value] of Object.entries(data.elements as Record<string, unknown>)) {
      const parsed = parseElement(value);
      if (parsed) elements[id] = parsed;
    }
    if (Object.keys(elements).length === 0) return null;
    const routeStyle = (ROUTE_STYLES as readonly string[]).includes(data.routeStyle as string)
      ? (data.routeStyle as RouteStyle)
      : undefined;
    return routeStyle ? { elements, routeStyle } : { elements };
  } catch {
    return null;
  }
}

export const serializeFreeTemplate = (template: FreeTemplate) => JSON.stringify(template);
