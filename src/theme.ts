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

/**
 * 앱 전체 글꼴은 Pretendard 하나로 통일한다 (iOS·Android 동일).
 * 굵기는 fontWeight가 아니라 굵기별 파일로 고른다. 커스텀 글꼴에 fontWeight를 얹으면
 * Android가 한 번 더 두껍게 그린다. 명조는 공유 카드 자유 배치 옵션으로만 남긴다.
 */
export const fonts = {
  /** 공유 카드 자유 배치의 '얇게' 옵션 전용 */
  light: 'Pretendard-Light',
  regular: 'Pretendard-Regular',
  semiBold: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
  extraBold: 'Pretendard-ExtraBold',
  /** 제목용. 자간을 조여 쓰는 쪽이 모던하게 보인다. */
  display: 'Pretendard-ExtraBold',
  /** 공유 카드 자유 배치의 명조 옵션 전용 */
  serif: 'NotoSerifKR-Bold',
};

export type CoverPalette = {
  sky: [string, string, string];
  glow: string;
  ground: string;
  road: string;
  /** 해·달의 자리와 크기. 아침·낮은 높고 작게, 저녁은 낮고 크게 둔다. */
  sun: { x: number; y: number; r: number };
  shade: number;
  stars: number;
  clouds: number;
};

/** 출발 시간대에 따라 달라지는 기본 커버. 사진이 없어도 카드가 비어 보이지 않게 한다. */
export const COVER_PALETTES: Record<DayPeriod, CoverPalette> = {
  lateNight: {
    sky: ['#10172E', '#26345C', '#3A2B52'],
    glow: '#D9E4FF',
    ground: '#0D0F18',
    road: '#17141C',
    sun: { x: 0.78, y: 0.18, r: 0.045 },
    shade: 0.58,
    stars: 0.5,
    clouds: 0,
  },
  // 아침은 노을이 아니라 옅은 파랑에서 크림빛으로 밝아지는 하늘이다.
  morning: {
    sky: ['#8FC7E8', '#CFE7EF', '#FFE3B8'],
    glow: '#FFF6D8',
    ground: '#5E7268',
    road: '#46545A',
    sun: { x: 0.76, y: 0.2, r: 0.055 },
    shade: 0.42,
    stars: 0,
    clouds: 0.5,
  },
  afternoon: {
    sky: ['#6FB6E8', '#A8D8EE', '#FFE9BE'],
    glow: '#FFF3C4',
    ground: '#61766A',
    road: '#4A585E',
    sun: { x: 0.72, y: 0.16, r: 0.05 },
    shade: 0.42,
    stars: 0,
    clouds: 0.45,
  },
  evening: {
    sky: ['#F7B267', '#D96C6C', '#4B3654'],
    glow: '#FFEBBE',
    ground: '#1D2233',
    road: '#17141C',
    sun: { x: 0.74, y: 0.34, r: 0.075 },
    shade: 0.58,
    stars: 0.12,
    clouds: 0.12,
  },
  night: {
    sky: ['#1D2148', '#4A2B5C', '#241A33'],
    glow: '#FFE3EE',
    ground: '#0D0D16',
    road: '#17141C',
    sun: { x: 0.78, y: 0.18, r: 0.045 },
    shade: 0.58,
    stars: 0.45,
    clouds: 0,
  },
};

/** 느림 → 빠름. 한 색상의 명도 단계라 색각 이상이 있어도 구분된다. */
export const SPEED_RAMP = ['#9A4A16', '#C05F17', '#E87722', '#FFA45C', '#FFD3AD'];

/** 지도 위 경로 둘레의 은은한 빛 */
export const ROUTE_GLOW = 'rgba(255, 138, 61, 0.32)';
