/**
 * 리캡 영상 꾸미기의 선택지와 기본값. 프리셋을 고르면 세부 값이 한 번에 바뀌고, 그 뒤에 하나씩 덮어쓴다.
 */
export const RECAP_PRESETS = ['plain', 'classic', 'vivid'] as const;
export type RecapPreset = (typeof RECAP_PRESETS)[number];
export const ROUTE_COLORS = ['orange', 'white', 'mint', 'pink', 'yellow', 'blue'] as const;
export type RouteColor = (typeof ROUTE_COLORS)[number];
export const SHADES = ['light', 'normal', 'dark'] as const;
export type RecapShade = (typeof SHADES)[number];
export const GLOWS = ['none', 'weak', 'normal', 'strong'] as const;
export type RecapGlow = (typeof GLOWS)[number];
export const PARTICLES = ['none', 'sparkle', 'light'] as const;
export type RecapParticles = (typeof PARTICLES)[number];
export const NUMBER_MOTIONS = ['soft', 'pop'] as const;
export type NumberMotion = (typeof NUMBER_MOTIONS)[number];

/** 프리셋이 정하고 세부 조정으로 덮어쓸 수 있는 값 */
type Details = { route: RouteColor; shade: RecapShade; glow: RecapGlow; particles: RecapParticles; numbers: NumberMotion };
/** preset은 바탕(흑백·노을·그라데이션)과 선 굵기를 정한다. 지도와 브랜드는 프리셋이 바꾸지 않는다. */
export type RecapStyle = Details & { preset: RecapPreset; map: boolean; brand: boolean };

const PRESET_DETAILS: Record<RecapPreset, Details> = {
  plain: { route: 'white', shade: 'normal', glow: 'none', particles: 'none', numbers: 'soft' },
  classic: { route: 'orange', shade: 'normal', glow: 'normal', particles: 'none', numbers: 'soft' },
  vivid: { route: 'pink', shade: 'normal', glow: 'strong', particles: 'sparkle', numbers: 'pop' },
};

export const DEFAULT_RECAP_STYLE: RecapStyle = { preset: 'classic', map: true, brand: true, ...PRESET_DETAILS.classic };

export const applyPreset = (style: RecapStyle, preset: RecapPreset): RecapStyle => ({ ...style, preset, ...PRESET_DETAILS[preset] });

/** 프리셋을 고른 뒤 세부 값을 바꿨는지 */
export const isPresetChanged = (style: RecapStyle) =>
  Object.entries(PRESET_DETAILS[style.preset]).some(([k, v]) => style[k as keyof Details] !== v);

/** 저장한 값을 읽는다. 없어진 선택지나 깨진 값은 기본값으로 바꾼다. */
export function parseRecapStyle(json: string | null | undefined): RecapStyle {
  let saved: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(json ?? '{}');
    if (value && typeof value === 'object') saved = value as Record<string, unknown>;
  } catch {
    // 깨진 값은 기본값으로 시작한다
  }
  const pick = <T extends string>(list: readonly T[], value: unknown, fallback: T) => list.find((v) => v === value) ?? fallback;
  const preset = pick(RECAP_PRESETS, saved.preset, 'classic');
  const base = PRESET_DETAILS[preset];
  return {
    preset,
    route: pick(ROUTE_COLORS, saved.route, base.route),
    shade: pick(SHADES, saved.shade, base.shade),
    glow: pick(GLOWS, saved.glow, base.glow),
    particles: pick(PARTICLES, saved.particles, base.particles),
    numbers: pick(NUMBER_MOTIONS, saved.numbers, base.numbers),
    map: saved.map !== false,
    brand: saved.brand !== false,
  };
}

export const MAX_TITLE = 20;
export const MAX_COMMENT = 30;
/** 영상에 들어가는 문구. 비우면 제목은 기본 문구, 코멘트는 없음이다. */
export type RecapTexts = { title: string; comment: string };

/** 여러 줄이나 겹친 공백은 한 칸으로 */
export const cleanText = (s: string, max: number) => [...s.replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();

// ── 색 ───────────────────────────────────────────────

/** fresh는 처음 간 길에 쓰는 더 밝은 색, label은 날짜 같은 작은 글자에 쓰는 색 */
export const ROUTE_PALETTE: Record<RouteColor, { route: string; fresh: string; label?: string }> = {
  orange: { route: '#FF8A3D', fresh: '#FFD3AD', label: '#FFB25E' },
  white: { route: '#D6D1CC', fresh: '#FFFFFF' },
  mint: { route: '#4FDDB0', fresh: '#CFFFEE' },
  pink: { route: '#FF5FA8', fresh: '#FFD3E8' },
  yellow: { route: '#FFC933', fresh: '#FFF0B8' },
  blue: { route: '#4F9DFF', fresh: '#CFE4FF' },
};

export type Look = {
  bg: string;
  /** 가운데에서 번지는 빛. 없으면 단색 */
  center: string | null;
  /** 위에서 아래로 번지는 그라데이션. 지도 위에도 옅게 덮는다. */
  wash: [string, string, string] | null;
  text: string;
  muted: string;
  map: { land: string; water: string; green: string; road: string };
  /** 지난 경로와 그리는 중인 경로의 굵기 */
  lines: { done: number; head: number };
  /** 경로 가운데에 흰 심을 넣어 네온처럼 보이게 한다 */
  neon: boolean;
};

export const LOOKS: Record<RecapPreset, Look> = {
  plain: {
    bg: '#121212',
    center: null,
    wash: null,
    text: '#FFFFFF',
    muted: '#B4B4B4',
    map: { land: '#151515', water: '#202224', green: '#1A1A1A', road: '#FFFFFF' },
    lines: { done: 4, head: 5 },
    neon: false,
  },
  classic: {
    bg: '#17121D',
    center: '#33202F',
    wash: null,
    text: '#FFF7EA',
    muted: '#CBBBA9',
    map: { land: '#1A151F', water: '#10192B', green: '#1A1D20', road: '#FFE8CC' },
    lines: { done: 7, head: 9 },
    neon: false,
  },
  vivid: {
    bg: '#130B26',
    center: null,
    wash: ['#3A1478', '#8A1F68', '#123A78'],
    text: '#FFFFFF',
    muted: '#D9CBEA',
    map: { land: '#150E28', water: '#0C1838', green: '#171530', road: '#F0DCFF' },
    lines: { done: 7, head: 9 },
    neon: true,
  },
};

/** 배경 어둡기. 배경 밝기에 곱한다. */
export const SHADE_GAIN: Record<RecapShade, number> = { light: 1.5, normal: 1, dark: 0.55 };

/** 경로 둘레의 빛. blurs는 지난 경로를 흐린 [번짐, 세기], head는 그리는 중인 경로의 번짐 */
export const GLOW: Record<RecapGlow, { blurs: [number, number][]; head: { width: number; blur: number; alpha: number } | null }> = {
  none: { blurs: [], head: null },
  weak: { blurs: [[9, 0.7]], head: { width: 16, blur: 10, alpha: 0.32 } },
  normal: { blurs: [[11, 1.5]], head: { width: 20, blur: 14, alpha: 0.55 } },
  strong: { blurs: [[24, 2.6], [9, 1.8]], head: { width: 30, blur: 24, alpha: 0.9 } },
};
