import { Platform } from 'react-native';

import type { DayPeriod } from '@/lib/format';

/**
 * 골든아워 필름 다이어리 테마.
 * 기록표 같은 차가운 회색 대신, 노을이 진 뒤의 따뜻한 어둠과 크림빛 글자를 쓴다.
 */
export const colors = {
  bg: '#17121D',
  bgElevated: '#211826',
  surface: 'rgba(255, 244, 226, 0.08)',
  surfaceSolid: '#2A1F2E',
  glass: 'rgba(24, 17, 27, 0.86)',
  line: 'rgba(255, 232, 204, 0.18)',
  text: '#FFF7EA',
  muted: '#CBBBA9',
  accent: '#FF8A3D',
  accentSoft: '#FFB25E',
  rose: '#E85D75',
  cream: '#FFF4E2',
  ink: '#2B2118',
  onAccent: '#2A1206',
  danger: '#FF7A7A',
};

export const fonts = {
  /** 제목처럼 일기 같은 문장에만 쓴다. 숫자와 날짜는 기본 산세리프가 더 잘 읽힌다. */
  display: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
};

export type CoverPalette = {
  sky: [string, string, string];
  glow: string;
  ground: string;
};

/** 출발 시간대에 따라 달라지는 기본 커버. 사진이 없어도 카드가 비어 보이지 않게 한다. */
export const COVER_PALETTES: Record<DayPeriod, CoverPalette> = {
  lateNight: { sky: ['#1B2340', '#3A2B52', '#14131D'], glow: '#D9E4FF', ground: '#0D0F18' },
  morning: { sky: ['#F6C177', '#EFA08A', '#7D6A8A'], glow: '#FFF0C2', ground: '#2C2A3A' },
  afternoon: { sky: ['#F2B880', '#E88B6D', '#6E5570'], glow: '#FFE8B5', ground: '#2A2438' },
  evening: { sky: ['#F7B267', '#D96C6C', '#4B3654'], glow: '#FFEBBE', ground: '#1D2233' },
  night: { sky: ['#2B2A63', '#6D2B63', '#14131D'], glow: '#FFD6E8', ground: '#0D0D16' },
};

/** 느림 → 빠름. 한 색상의 명도 단계라 색각 이상이 있어도 구분된다. */
export const SPEED_RAMP = ['#9A4A16', '#C05F17', '#E87722', '#FFA45C', '#FFD3AD'];

/** 지도 위 경로 둘레의 은은한 빛 */
export const ROUTE_GLOW = 'rgba(255, 138, 61, 0.32)';
