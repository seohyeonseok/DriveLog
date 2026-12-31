/**
 * 공유 카드 꾸미기 옵션의 계산. React Native를 import하지 않아 테스트로 직접 실행한다.
 * 길이 단위는 모두 u(카드 폭의 1/100)다.
 */
import type { LayoutKey } from '../components/ShareCard';

/** default는 레이아웃이 원래 갖고 있던 자리·정렬을 그대로 쓴다 */
export type CardPosition = 'default' | 'top' | 'center' | 'bottom';
export type CardAlign = 'default' | 'left' | 'center' | 'right';
export type ShadeLevel = 'light' | 'default' | 'strong';
export type Shade = readonly [number, number, number];

/** 카드 안쪽 여백과 제목 줄 높이 */
export const PAD = 6;
export const HEADER = 6;

/** 내용이 제목 줄 바로 아래로 올라올 때 한 덩어리로 보이지 않게 두는 간격 */
export function headerGap(layout: LayoutKey, position: CardPosition, showTitle: boolean) {
  if (!showTitle || layout === 'bottom') return 0;
  if (position !== 'top' && !(layout === 'big' && position === 'center')) return 0;
  return layout === 'telemetry' || layout === 'sheet' ? 5.5 : 4;
}

/** 빅 넘버를 위·가운데·아래로 모을 때의 크기. height는 내용이 쓸 수 있는 높이 */
export function bigSizes(count: number, height: number) {
  // 정사각형처럼 낮은 카드에서는 숫자를 줄여 경로 자리를 남긴다
  const value = height > (100 - PAD * 2) * 1.1 ? 17 : 12;
  const gap = value === 17 ? 5 : 3;
  const text = count * (value * 1.2 + 4.5 + gap);
  const route = Math.max(0, Math.min(60, height - text));
  return { value, gap, route, spare: height - text - route };
}

/** 스피드 링의 지름과 남는 높이 */
export function ringSizes(count: number, height: number) {
  const size = Math.max(0, Math.min(100 - PAD * 2, height - (count > 1 ? 19 : 6)));
  return { size, spare: height - size - (count > 1 ? 17 : 0) };
}

type Context = { ratio: number; count: number; showTitle: boolean };

/** 고르면 카드가 실제로 달라지는 위치만. 원래 자리와 같은 위치는 뺀다. */
export function availablePositions(layout: LayoutKey, { ratio, count, showTitle }: Context): CardPosition[] {
  const height = (position: CardPosition) =>
    100 / ratio - PAD * 2 - (showTitle ? HEADER : 0) - headerGap(layout, position, showTitle);

  if (layout === 'big' || layout === 'ring') {
    const spare = (layout === 'big' ? bigSizes : ringSizes)(count, height('top')).spare;
    // 원래 고르게 퍼져 있어서 남는 높이가 넉넉해야 가운데로 모은 것이 달라 보인다
    return spare > 20 ? ['default', 'top', 'center', 'bottom'] : spare > 8 ? ['default', 'top', 'bottom'] : ['default'];
  }
  // 자유 배치는 요소마다 자리를 정하고, 하단 바는 아래가 원래 자리다
  if (layout === 'free' || layout === 'bottomBar') return ['default'];
  if (layout === 'sheet') {
    const panel = count * 7.4 + 9.5;
    const routeRoom = height('center') - panel - 2.5;
    const hasRoute = routeRoom > 16;
    const spare = height('center') - panel - (hasRoute ? Math.min(routeRoom, 80) + 3 : 0);
    const positions: CardPosition[] = ['default'];
    if (hasRoute || height('top') - panel > 6) positions.push('top');
    if (spare > 20) positions.push('center');
    return positions;
  }
  return ['default', 'top', 'center'];
}

/** 고르면 카드가 실제로 달라지는 정렬만 */
export function availableAligns(layout: LayoutKey): CardAlign[] {
  if (layout === 'sheet' || layout === 'free') return ['default'];
  return layout === 'big' || layout === 'ring' || layout === 'centerStack'
    ? ['default', 'left', 'right']
    : ['default', 'center', 'right'];
}

const SHADE_SCALE: Record<ShadeLevel, number> = { light: 0.55, default: 1, strong: 1.45 };

/** 배경 위에 바로 얹히는 글자 묶음의 높이. 자체 배경이 있거나 카드를 가득 채우는 레이아웃은 없다. */
const TEXT_HEIGHT: Partial<Record<LayoutKey, number>> = { route: 32, minimal: 24, strip: 17, centerStack: 52, editorial: 58 };

/** 글자가 놓인 곳이 가장 어둡고 위아래로 부드럽게 풀리는 그라데이션. offset은 카드 높이에 대한 비율 */
export function shadeStops(
  layout: LayoutKey,
  base: Shade,
  { position, level, ratio, showTitle }: { position: CardPosition; level: ShadeLevel; ratio: number; showTitle: boolean }
): { offset: number; opacity: number }[] {
  const text = TEXT_HEIGHT[layout];
  const total = 100 / ratio;
  // 작은 글자가 읽히는 만큼만 어둡게 해 사진을 살린다
  const strong = Math.min(Math.max(...base) * 0.8, 0.58);
  const rest = base[1];
  const brand = Math.max(rest, 0.3);
  const fade = 0.3;

  let stops: [number, number][];
  if (text && position === 'top') {
    const end = (PAD + (showTitle ? HEADER : 0) + headerGap(layout, position, showTitle) + text) / total;
    stops = [[0, strong], [end, strong], [Math.min(end + fade, 0.95), rest], [1, brand]];
  } else if (text && position === 'center') {
    const middle = 0.5 + (showTitle ? HEADER / 2 / total : 0);
    const half = text / 2 / total;
    const start = middle - half;
    const end = middle + half;
    stops = [
      [0, base[0]],
      [Math.max(start - fade, 0.05), Math.max(rest, base[0] / 2)],
      [start, strong],
      [end, strong],
      [Math.min(end + fade, 0.95), rest],
      [1, brand],
    ];
  } else {
    stops = [[0, base[0]], [0.35, base[1]], [1, base[2]]];
  }
  return stops.map(([offset, v]) => ({ offset, opacity: Math.min(0.92, v * SHADE_SCALE[level]) }));
}
