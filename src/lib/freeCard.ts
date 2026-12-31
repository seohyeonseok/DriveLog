/**
 * 공유 카드 자유 배치(금손 모드)의 요소 배치 계산.
 * React Native를 import하지 않아 테스트로 직접 실행한다.
 * 위치는 카드 전체에 대한 비율(0~1)이라 비율을 바꿔도 구도가 유지된다.
 * 가로는 정렬 기준점(왼쪽 정렬이면 왼쪽 끝), 세로는 중심이다. 글자 길이가 달라도 정렬선이 유지된다.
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
  /** 정렬 기준점 x (카드 폭 비율). 왼쪽·가운데·오른쪽 정렬에 따라 요소의 왼쪽 끝·중심·오른쪽 끝이다. */
  x: number;
  /** 중심점 y (카드 높이 비율) */
  y: number;
  scale: number;
  color: ElementColorKey;
  font: ElementFontKey;
  align: ElementAlign;
  opacity: number;
  hidden: boolean;
  /** 브랜드의 Log만 주황으로. 사용자가 색을 직접 고르면 꺼지고 고른 색이 전체에 적용된다. */
  accentLog?: boolean;
};

/** 경로 표시 방식. 기본은 경로만이고, 옅은 지도는 사용자가 켤 때만 나온다. */
export const ROUTE_STYLES = ['line', 'map', 'off'] as const;
export type RouteStyle = (typeof ROUTE_STYLES)[number];

/** 카드 배경. 투명은 인스타 스토리 사진 위에 올리는 스티커다. */
export const BACKGROUNDS = ['photo', 'sky', 'transparent'] as const;
export type CardBackground = (typeof BACKGROUNDS)[number];
/** 투명 스티커의 글자 색 */
export type StickerColor = 'white' | 'black';

export type FreeTemplate = {
  elements: Record<FreeElementId, FreeElement>;
  routeStyle?: RouteStyle;
  background?: CardBackground;
  stickerColor?: StickerColor;
};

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

/** 요소의 크기 (카드 폭·높이 비율) */
export type ElementSize = { w: number; h: number };

/** 정렬 기준점과 중심 사이의 거리 */
const alignOffset = (align: ElementAlign, w: number) => (align === 'left' ? w / 2 : align === 'right' ? -w / 2 : 0);

export const centerX = (e: Pick<FreeElement, 'x' | 'align'>, w: number) => e.x + alignOffset(e.align, w);
export const anchorX = (center: number, align: ElementAlign, w: number) => center - alignOffset(align, w);

/** 끄는 요소의 중심이 가운데에, 가장자리가 여백에 가까워지면 자석처럼 붙고 가이드 위치를 알려준다 */
export function snapPosition(
  x: number,
  y: number,
  size: ElementSize = { w: 0, h: 0 },
  threshold = SNAP_THRESHOLD
): SnapResult {
  const snap = (v: number, half: number, [start, middle, end]: readonly [number, number, number]) => {
    const spots = [
      { at: middle, guide: middle },
      { at: start + half, guide: start },
      { at: end - half, guide: end },
    ];
    const hit = spots.find((s) => Math.abs(v - s.at) <= threshold);
    return hit ? { value: hit.at, guide: hit.guide } : { value: v, guide: null };
  };
  const sx = snap(x, size.w / 2, SNAP_X);
  const sy = snap(y, size.h / 2, SNAP_Y);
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

export type FreePreset = 'record' | 'centerStack' | 'bottomBar' | 'editorial';

/**
 * 프리셋 감성에서 자유 배치로 넘어올 때의 시작 배치.
 * 가장 낮은 1:1 카드에서도 요소끼리 겹치지 않는 크기와 간격이다.
 */
export function seedFreeTemplate(
  preset: FreePreset,
  metricKeys: string[],
  textColor: ElementColorKey = 'black',
  /** 기록 스티커는 제목을 끈 채로 시작한다 */
  showTitle = true
): FreeTemplate {
  const elements: Record<FreeElementId, FreeElement> = {
    title: element({ x: 0.5, y: 0.08, scale: 0.9 }),
    route: element({ x: 0.5, y: 0.74, scale: 0.9, color: 'orange' }),
    brand: element({ x: 0.5, y: 0.94, scale: 0.9 }),
  };
  if (preset === 'record') {
    // 기록 스티커: 경로, 큰 숫자, 작은 지표 한 줄, 브랜드를 위쪽에 모은다. 지표는 하나씩 따로 옮길 수 있다.
    const top = showTitle ? 0.1 : 0;
    // 숨긴 제목은 다시 켰을 때 겹치지 않게 비어 있는 아래쪽에 둔다
    elements.title = element({ x: 0.5, y: showTitle ? 0.08 : 0.85, scale: 0.7, color: textColor, hidden: !showTitle });
    elements.route = element({ x: 0.5, y: 0.145 + top, scale: MIN_SCALE, color: 'orange' });
    elements.brand = element({ x: 0.5, y: 0.71 + top, scale: 0.9, color: textColor, font: 'heavy', accentLog: true });
    const [hero, ...rest] = metricKeys.slice(0, 4);
    if (hero) elements[metricElementId(hero)] = element({ x: 0.5, y: 0.395 + top, scale: 1.6, color: textColor, font: 'heavy' });
    rest.forEach((key, i) => {
      const x = rest.length === 1 ? 0.5 : rest.length === 2 ? 0.34 + i * 0.32 : 0.21 + i * 0.29;
      elements[metricElementId(key)] = element({ x, y: 0.605 + top, scale: MIN_SCALE, color: textColor, font: 'heavy' });
    });
  } else if (preset === 'bottomBar') {
    elements.title = element({ x: 0.08, y: 0.08, align: 'left', scale: 0.9 });
    elements.brand = element({ x: 0.92, y: 0.08, align: 'right' });
    elements.route = element({ x: 0.5, y: 0.55, color: 'orange', hidden: true });
    const shown = metricKeys.slice(0, 4);
    const crowded = shown.length > 3;
    const start = crowded ? 0.16 : 0.2;
    shown.forEach((key, i) => {
      elements[metricElementId(key)] = element({
        x: shown.length === 1 ? 0.5 : start + ((1 - start * 2) * i) / (shown.length - 1),
        y: 0.9,
        font: 'heavy',
        scale: crowded ? 0.7 : 0.85,
      });
    });
  } else if (preset === 'editorial') {
    const text = { align: 'left', color: textColor } as const;
    elements.title = element({ ...text, x: 0.08, y: 0.08, scale: 0.9 });
    elements.brand = element({ ...text, x: 0.08, y: 0.94, scale: 0.9 });
    elements.route = element({ x: 0.72, y: 0.82, scale: 0.86, color: 'orange', hidden: true });
    metricKeys.slice(0, 7).forEach((key, i) => {
      elements[metricElementId(key)] =
        i === 0
          ? element({ ...text, x: 0.08, y: 0.3, font: 'heavy', scale: 1.7 })
          : element({ ...text, x: 0.08 + ((i - 1) % 3) * 0.29, y: 0.52 + Math.floor((i - 1) / 3) * 0.14, scale: 0.8 });
    });
  } else {
    // 센터 스택: 지표는 가운데에 쌓고 경로는 그 아래, 브랜드는 맨 아래
    const shown = metricKeys.slice(0, 5);
    const [top, step, scale, route] =
      shown.length <= 3
        ? [0.22, 0.14, 0.85, { y: 0.74, scale: 0.9 }]
        : shown.length === 4
          ? [0.2, 0.12, 0.75, { y: 0.77, scale: 0.86 }]
          : [0.18, 0.095, 0.6, { y: 0.762, scale: 0.86 }];
    shown.forEach((key, i) => {
      elements[metricElementId(key)] = element({ x: 0.5, y: top + step * i, scale });
    });
    elements.route = element({ x: 0.5, color: 'orange', ...route });
  }
  return { elements };
}

/** 자유 배치 요소의 기준 크기. u(카드 폭의 1/100) 단위이고 요소 배율을 곱해 쓴다. */
export const ROUTE_BOX = { w: 46, h: 34 };

/** 지도가 이보다 작으면 Apple 지도 로고가 사라진다. 지도를 켜면 이 크기 아래로 줄이지 않는다. */
export const MIN_MAP_SCALE = 0.86;

/** 옅은 지도를 켰을 때 저작권 표시가 남는 크기로 맞춘다 */
export function withMapScale(template: FreeTemplate): FreeTemplate {
  const { route } = template.elements;
  if (!route || route.scale >= MIN_MAP_SCALE) return template;
  return { ...template, elements: { ...template.elements, route: { ...route, scale: MIN_MAP_SCALE } } };
}

/** 아직 화면에 그려 재지 못한 요소의 어림 크기. 실제 글자보다 조금 넉넉하다. */
export function estimateSize(id: FreeElementId, scale: number, cardRatio: number): ElementSize {
  const [w, h] =
    id === 'route' ? [ROUTE_BOX.w, ROUTE_BOX.h] : id === 'title' ? [50, 11.5] : id === 'brand' ? [26, 5.5] : [34, 16];
  return { w: (w * scale) / 100, h: (h * scale * cardRatio) / 100 };
}

type Placement = {
  /** 카드에 나올 지표. 앞에서부터 순서대로 */
  metricKeys: string[];
  /** 실제로 잰 크기. 없는 요소는 어림값을 쓴다. */
  sizes: Record<FreeElementId, ElementSize>;
  /** 카드 가로/세로 */
  cardRatio: number;
  /** 카드에 보이지 않아 자리를 차지하지 않는 요소 */
  ignore?: FreeElementId[];
};

/**
 * 자리가 없는 새 지표를 비어 있는 곳에 넣는다. 이미 자리가 있는 요소는 건드리지 않는다.
 * 빈 곳이 없으면 가운데에 두고 centered로 알려, 바로 끌 수 있게 선택해 준다.
 */
export function placeNewMetrics(
  template: FreeTemplate,
  { metricKeys, sizes, cardRatio, ignore = [] }: Placement
): { template: FreeTemplate; centered: FreeElementId | null } {
  const elements = { ...template.elements };
  const fallback = seedFreeTemplate('centerStack', []).elements;
  for (const id of ['title', 'route', 'brand']) elements[id] ??= fallback[id];

  const metricIds = metricKeys.map(metricElementId);
  const taken = ['title', 'route', 'brand', ...metricIds]
    .filter((id) => elements[id] && !elements[id].hidden && !ignore.includes(id))
    .map((id) => {
      const e = elements[id];
      const size = sizes[id] ?? estimateSize(id, e.scale, cardRatio);
      return { x: centerX(e, size.w), y: e.y, ...size };
    });
  // 이미 있는 지표와 같은 모습으로 넣되, 유난히 큰 첫 지표는 따라 하지 않는다
  const style = metricIds
    .flatMap((id) => (elements[id] ? [elements[id]] : []))
    .reduce<FreeElement | null>((small, e) => (small && small.scale <= e.scale ? small : e), null);

  let centered: FreeElementId | null = null;
  for (const id of metricIds) {
    if (elements[id]) continue;
    const next = element({ x: 0.5, y: 0.5, scale: style?.scale ?? 1, color: style?.color ?? 'white', font: style?.font ?? 'sans' });
    const size = estimateSize(id, next.scale, cardRatio);
    const spot = freeSpot(taken, size);
    if (spot) Object.assign(next, spot);
    else centered = id;
    elements[id] = next;
    taken.push({ x: next.x, y: next.y, ...size });
  }
  return { template: { ...template, elements }, centered };
}

/** 가운데 열부터 위에서 아래로 훑어 다른 요소와 겹치지 않는 첫 자리 */
function freeSpot(taken: ({ x: number; y: number } & ElementSize)[], { w, h }: ElementSize) {
  const gap = 0.01;
  const margin = 0.04;
  const side = margin + w / 2;
  for (const x of [0.5, side, 1 - side]) {
    for (let y = margin + h / 2; y <= 1 - margin - h / 2 + 1e-9; y += 0.01) {
      const clear = taken.every(
        (r) => Math.abs(r.x - x) >= (r.w + w) / 2 + gap || Math.abs(r.y - y) >= (r.h + h) / 2 + gap
      );
      if (clear) return { x, y };
    }
  }
  return null;
}

export function updateElement(
  template: FreeTemplate,
  id: FreeElementId,
  patch: Partial<FreeElement>
): FreeTemplate {
  const current = template.elements[id];
  if (!current) return template;
  const next = { ...current, ...patch };
  if (patch.color) delete next.accentLog;
  const { x, y } = clampPosition(next.x, next.y);
  return {
    ...template,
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
    ...(e.accentLog === true && { accentLog: true }),
  };
}

/** 저장된 내 템플릿. 깨졌으면 null이라 기본 배치로 시작한다. */
export function parseFreeTemplate(raw: string | null | undefined): FreeTemplate | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<'elements' | 'routeStyle' | 'background' | 'stickerColor', unknown>;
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
    // 배경·글자색이 없던 때 저장한 템플릿도 그대로 읽는다
    const background = BACKGROUNDS.find((b) => b === data.background);
    const stickerColor = (['white', 'black'] as const).find((c) => c === data.stickerColor);
    return {
      elements,
      ...(routeStyle && { routeStyle }),
      ...(background && { background }),
      ...(stickerColor && { stickerColor }),
    };
  } catch {
    return null;
  }
}

export const serializeFreeTemplate = (template: FreeTemplate) => JSON.stringify(template);
