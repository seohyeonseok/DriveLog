import { createContext, use, useEffect, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Image, Platform, StyleSheet, View, type LayoutChangeEvent, type TextProps, type TextStyle } from 'react-native';
import MapView from 'react-native-maps';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import type { Drive } from '@/lib/db';
import {
  ELEMENT_COLORS,
  metricElementId,
  ROUTE_BOX,
  type ElementFontKey,
  type FreeElement,
  type ElementSize,
  type FreeTemplate,
  type CardBackground,
  type RouteStyle,
  type StickerColor,
} from '@/lib/freeCard';
import { DEFAULT_PHOTO_TRANSFORM, photoRect, type PhotoTransform } from '@/lib/photoFrame';
import type { MetricItem } from '@/lib/driveMetrics';
import { driveTitle, useI18n, type TranslationKey } from '@/lib/i18n';
import { routeAspect, routeMapRegion, speedProfile, toPath, withMapFooter, type RoutePoint } from '@/lib/route';
import {
  bigSizes,
  HEADER,
  headerGap,
  PAD,
  RECORD,
  recordSizes,
  ringSizes,
  shadeStops,
  STACK,
  stackSizes,
  type CardAlign,
  type CardPosition,
  type Shade,
  type ShadeLevel,
} from '@/lib/shareOptions';
import { colors, fonts, SPEED_RAMP } from '@/theme';

import { DriveCover } from './DriveCover';
import { canShowMap } from './RouteMap';
import { RouteView } from './RouteView';
import { Text } from './Text';

/** value = 가로/세로 */
export const RATIOS = { '4:5': 4 / 5, '1:1': 1, '9:16': 9 / 16 } as const;
export type RatioKey = keyof typeof RATIOS;

/** max: 들어가는 지표 수, shade·skyShade: 사진·하늘 위를 어둡게 덮는 정도(위, 1/3 지점, 아래) */
export const LAYOUTS = {
  // 들어오자마자 보이는 기본 템플릿. 위쪽에 모아 사진 속 차를 가리지 않는다.
  record: { label: 'share.layoutRecord', max: 4, shade: [0.5, 0, 0.2], skyShade: [0.28, 0, 0.2] },
  // 똥손용 기본 감성 프리셋. 사진이 주인공이라 어둡기는 최소로 둔다.
  centerStack: { label: 'share.layoutCenterStack', max: 3, shade: [0.15, 0, 0.25], skyShade: [0.2, 0, 0.2] },
  bottomBar: { label: 'share.layoutBottomBar', max: 4, shade: [0, 0, 0.35], skyShade: [0.1, 0, 0.25] },
  editorial: { label: 'share.layoutEditorial', max: 7, shade: [0, 0, 0.1], skyShade: [0.15, 0, 0.15] },
  // 금손용 자유 배치. 요소마다 자리·색·글꼴을 직접 정한다.
  free: { label: 'share.layoutFree', max: 8, shade: [0.1, 0, 0.15], skyShade: [0.1, 0, 0.15] },
  bottom: { label: 'share.layoutBottom', max: 4, shade: [0, 0, 0.15], skyShade: [0, 0, 0.15] },
  route: { label: 'share.layoutRoute', max: 4, shade: [0.5, 0.4, 0.75], skyShade: [0.5, 0.1, 0.35] },
  minimal: { label: 'share.layoutMinimal', max: 1, shade: [0.35, 0, 0.75], skyShade: [0.5, 0, 0.3] },
  big: { label: 'share.layoutBig', max: 3, shade: [0.45, 0.4, 0.6], skyShade: [0.5, 0.35, 0.4] },
  strip: { label: 'share.layoutStrip', max: 4, shade: [0.4, 0.15, 0.85], skyShade: [0.5, 0.1, 0.35] },
  ring: { label: 'share.layoutRing', max: 4, shade: [0.5, 0.5, 0.65], skyShade: [0.5, 0.35, 0.4] },
  telemetry: { label: 'share.layoutTelemetry', max: 6, shade: [0.4, 0, 0.5], skyShade: [0.5, 0, 0.2] },
  sheet: { label: 'share.layoutSheet', max: 8, shade: [0.4, 0.3, 0.6], skyShade: [0.5, 0.1, 0.2] },
} as const satisfies Record<string, { label: TranslationKey; max: number; shade: Shade; skyShade: Shade }>;
export type LayoutKey = keyof typeof LAYOUTS;

/** 템플릿 구성 커스텀. 기본값은 기존 카드 모습 그대로다. */
export type ShareCardOptions = {
  position: CardPosition;
  align: CardAlign;
  shade: ShadeLevel;
  showTitle: boolean;
  showBrand: boolean;
  /** 경로 표시 방식. 기본은 경로만, 옅은 지도는 켤 때만 나온다. */
  routeStyle: RouteStyle;
  /** 에디토리얼 글자 색. auto는 사진이 있으면 검정, 없으면 흰색이다. */
  textColor: 'auto' | 'black' | 'white';
  background: CardBackground;
  /** 투명 배경에서만 쓰는 글자 색 */
  stickerColor: StickerColor;
};

export const DEFAULT_SHARE_OPTIONS: ShareCardOptions = {
  position: 'default',
  align: 'default',
  shade: 'default',
  showTitle: true,
  showBrand: true,
  routeStyle: 'line',
  textColor: 'auto',
  background: 'sky',
  stickerColor: 'white',
};

export const editorialColor = (options: ShareCardOptions, hasPhoto: boolean) =>
  options.textColor === 'auto' ? (hasPhoto ? 'black' : 'white') : options.textColor;

/** 글자색 토글이 카드를 실제로 바꾸는 레이아웃만. 필름은 크림 종이 위 글자, 자유 배치는 요소마다 색을 고른다. */
export const hasStickerColor = (layout: LayoutKey) => layout !== 'bottom' && layout !== 'free';

export type SharePhoto = { uri: string; width: number; height: number };

type Props = {
  ref?: Ref<ComponentRef<typeof View>>;
  drive: Drive;
  photo: SharePhoto | null;
  photoTransform?: PhotoTransform;
  options?: ShareCardOptions;
  /** 자유 배치 레이아웃의 요소 배치 */
  freeTemplate?: FreeTemplate;
  metrics: MetricItem[];
  layout: LayoutKey;
  width: number;
  height: number;
  onPhotoLoad: () => void;
  /** 옅은 지도를 새로 그리기 시작하면 false, 다 그려지면 true */
  onMapLoad?: (loaded: boolean) => void;
  /** 자유 배치 요소의 실제 크기 (카드 비율) */
  onElementSize?: (id: string, size: ElementSize) => void;
};

/** u = 카드 폭의 1/100. 모든 크기를 여기에 비례시켜 미리보기와 결과물이 같게 한다. */
type BodyProps = {
  drive: Drive;
  metrics: MetricItem[];
  hasPhoto: boolean;
  onMapLoad?: (loaded: boolean) => void;
  u: number;
  width: number;
  height: number;
  options: ShareCardOptions;
  align: Exclude<CardAlign, 'default'>;
};

/** 글자가 놓이는 바탕. 투명 스티커는 어떤 사진 위에 놓일지 몰라 그림자를 넓게 번지게 한다. */
type Tone = 'card' | StickerColor;
const CardTone = createContext<Tone>('card');

/** 투명 스티커의 글자 둘레에 두는 그림자 자리 */
const SHADOW_ROOM = 3;
const ShadowRoom = createContext(false);

/** 줄바꿈 없는 공백 5개의 폭이 Pretendard에서 글자 크기의 약 1.18배다 */
const NBSP = '\u00A0'.repeat(5);
const NBSP_SIZE = SHADOW_ROOM / 1.18;

/** 카드 위 글자. 투명 스티커에서는 그림자가 잘리지 않게 양옆에 자리를 만든다. */
function CardText({ u, children, ...props }: TextProps & { u: number }) {
  const room = use(ShadowRoom) && Platform.OS === 'android';
  const pad = room && <Text style={{ fontSize: u * NBSP_SIZE, letterSpacing: 0 }}>{NBSP}</Text>;
  return (
    <Text allowFontScaling={false} {...props}>
      {pad}
      {children}
      {pad}
    </Text>
  );
}

const toneStyle = (tone: Tone, u: number): TextStyle =>
  tone === 'card'
    ? shadow(u)
    : {
        color: tone === 'white' ? '#FFFFFF' : colors.ink,
        textShadowColor: tone === 'white' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.35)',
        textShadowRadius: u * 3,
        textShadowOffset: { width: 0, height: 0 },
        // 그림자는 글자 상자 밖에서 잘린다. 자리는 그대로 두고 상자만 넓혀 투명 배경에 네모난 자국이 남지 않게 한다.
        paddingVertical: u * SHADOW_ROOM,
        marginVertical: -u * SHADOW_ROOM,
        // Android는 가로로는 안쪽 여백도 그림자를 자르므로 CardText가 공백 글자로 자리를 만든다
        paddingHorizontal: Platform.OS === 'android' ? 0 : u * SHADOW_ROOM,
        marginHorizontal: -u * SHADOW_ROOM,
      };
const useTextTone = (u: number) => toneStyle(use(CardTone), u);

/** 투명 스티커의 경로는 레이아웃과 관계없이 주황이다. 카드에서는 레이아웃이 정한 색(없으면 속도별 색)을 쓴다. */
function useRouteTone(color?: string): { color?: string; onLight?: boolean; outline?: boolean } {
  const tone = use(CardTone);
  return tone === 'card' ? { color } : { color: colors.accent, onLight: tone === 'black', outline: false };
}

/** 노을 하늘과 사진 위에서 모두 보이는 경로 색 */
const ROUTE = colors.cream;

/** 필름 다이어리 레이아웃의 크림색 테두리와 아래 글 자리 */
const FRAME = 3.2;
const CAPTION = 33;

/** 사진이 들어가는 영역의 크기. 제스처 계산과 카드 렌더링이 같은 값을 쓴다. */
export function shareBackdropSize(
  layout: LayoutKey,
  width: number,
  height: number,
  position: CardPosition = 'default'
) {
  const u = width / 100;
  if (layout !== 'bottom') return { width, height };
  // 가운데 캡션은 사진 위에 띠로 얹혀 사진이 더 크게 보인다
  const caption = position === 'center' ? 0 : CAPTION;
  return { width: width - u * FRAME * 2, height: height - u * (FRAME + caption) };
}

/** 카드 왼쪽 위를 기준으로 사진 영역이 시작되는 자리 */
export function shareBackdropOffset(layout: LayoutKey, width: number, position: CardPosition = 'default') {
  const u = width / 100;
  if (layout !== 'bottom') return { x: 0, y: 0 };
  return { x: u * FRAME, y: u * (FRAME + (position === 'top' ? CAPTION : 0)) };
}

/** 화면 미리보기이자 그대로 캡처되는 결과물 */
export function ShareCard({ ref, layout, width, height, options = DEFAULT_SHARE_OPTIONS, ...props }: Props) {
  const film = layout === 'bottom';
  const free = layout === 'free';
  const record = layout === 'record';
  const sticker = options.background === 'transparent';
  const tone: Tone = sticker && hasStickerColor(layout) ? options.stickerColor : 'card';
  const { drive, metrics } = props;
  const u = width / 100;
  const Body = BODIES[layout];
  const align = resolveAlign(layout, options.align);
  const backdrop = shareBackdropSize(layout, width, height, options.position);
  const gap = headerGap(layout, options.position, options.showTitle);
  const header = (options.showTitle && !record ? HEADER : 0) + gap;

  return (
    // collapsable=false: Android가 이 View를 최적화로 없애면 캡처할 수 없다
    <View
      ref={ref}
      collapsable={false}
      style={{
        direction: 'ltr',
        width,
        height,
        backgroundColor: sticker ? 'transparent' : film ? colors.cream : colors.surfaceSolid,
        overflow: 'hidden',
      }}>
      {film ? (
        <>
          {sticker ? (
            <FilmFrame width={width} height={height} hole={{ ...shareBackdropOffset(layout, width, options.position), ...backdrop }} radius={u * 1.2} />
          ) : (
          <View
            style={{
              margin: u * FRAME,
              marginTop: options.position === 'top' ? u * (FRAME + CAPTION) : u * FRAME,
              borderRadius: u * 1.2,
              overflow: 'hidden',
            }}>
            <Backdrop {...props} layout={layout} options={options} width={backdrop.width} height={backdrop.height} />
          </View>
          )}
          <FilmCaption drive={drive} metrics={metrics} u={u} options={options} align={align} />
        </>
      ) : free ? (
        <>
          {!sticker && <Backdrop {...props} layout={layout} options={options} width={width} height={height} />}
          <ShadowRoom value={sticker}>
          <FreeLayer
            drive={drive}
            metrics={metrics}
            template={props.freeTemplate}
            options={options}
            width={width}
            height={height}
            onMapLoad={props.onMapLoad}
            onElementSize={props.onElementSize}
          />
          </ShadowRoom>
        </>
      ) : (
        <CardTone value={tone}>
          <ShadowRoom value={sticker}>
          {!sticker && <Backdrop {...props} layout={layout} options={options} width={width} height={height} />}
          <View style={[StyleSheet.absoluteFill, { padding: u * PAD }]}>
            {options.showTitle && !record && (
              <Header
                drive={drive}
                u={u}
                align={align}
                ink={!sticker && layout === 'editorial' && editorialColor(options, !!props.photo) === 'black'}
              />
            )}
            <View style={{ flex: 1, marginTop: u * gap }}>
              <Body
                drive={drive}
                metrics={metrics}
                hasPhoto={!!props.photo}
                onMapLoad={props.onMapLoad}
                u={u}
                width={width - u * PAD * 2}
                height={height - u * (PAD * 2 + header)}
                options={options}
                align={align}
              />
            </View>
          </View>
          {options.showBrand && !PRESET_LAYOUTS.includes(layout) && <Brand u={u} />}
          </ShadowRoom>
        </CardTone>
      )}
    </View>
  );
}

/** 브랜드 자리를 레이아웃이 직접 정하는 프리셋들 */
const PRESET_LAYOUTS: LayoutKey[] = ['record', 'centerStack', 'bottomBar', 'editorial'];

/** 레이아웃마다 원래 정렬이 다르다. 빅 넘버·스피드 링·센터 스택·기록 스티커는 가운데가 기본이다. */
function resolveAlign(layout: LayoutKey, align: CardAlign): Exclude<CardAlign, 'default'> {
  if (align !== 'default') return align;
  return layout === 'big' || layout === 'ring' || layout === 'centerStack' || layout === 'record' ? 'center' : 'left';
}

const alignItemsOf = (align: Exclude<CardAlign, 'default'>) =>
  align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';

/** 위치 옵션에 맞는 세로 정렬. default는 레이아웃의 원래 자리다. */
function justifyOf(position: CardPosition, fallback: 'flex-start' | 'center' | 'flex-end') {
  return position === 'top'
    ? 'flex-start'
    : position === 'center'
      ? 'center'
      : position === 'bottom'
        ? 'flex-end'
        : fallback;
}

/** 사진, 없으면 달린 시간대의 하늘. 위에 글자가 읽히도록 어둡게 덮는다. */
function Backdrop({
  drive,
  photo,
  photoTransform = DEFAULT_PHOTO_TRANSFORM,
  layout,
  options,
  width,
  height,
  onPhotoLoad,
}: Omit<Props, 'ref' | 'metrics'> & { options: ShareCardOptions }) {
  const stops = shadeStops(layout, LAYOUTS[layout][photo ? 'shade' : 'skyShade'], {
    position: options.position,
    level: options.shade,
    ratio: width / height,
    showTitle: options.showTitle,
  });
  const shadeColor = photo ? '#000' : colors.bg;
  const rect = photo ? photoRect(photoTransform, { width, height }, photo) : null;
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      {photo && rect ? (
        <Image
          source={{ uri: photo.uri }}
          style={{ position: 'absolute', left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
          resizeMode="cover"
          fadeDuration={0}
          onLoad={onPhotoLoad}
        />
      ) : (
        <DriveCover startedAt={drive.startedAt} width={width + 2} height={height + 2} style={styles.shade} />
      )}
      {/* 카드 크기가 소수라 반올림되면 가장자리에 사진이 한 줄 새어 나온다. 조금 넘치게 덮는다. */}
      <Svg width={width + 2} height={height + 2} style={styles.shade}>
        <Defs>
          <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
            {stops.map(({ offset, opacity }) => (
              <Stop key={offset} offset={offset} stopColor={shadeColor} stopOpacity={opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width={width + 2} height={height + 2} fill="url(#shade)" />
      </Svg>
    </View>
  );
}

function Header({
  drive,
  u,
  align,
  ink,
}: {
  drive: Drive;
  u: number;
  align: Exclude<CardAlign, 'default'>;
  /** 밝은 사진 위 검은 글자 */
  ink?: boolean;
}) {
  const { t, fmt } = useI18n();
  const glow = ink ? inkGlow(u) : undefined;
  if (align === 'center') {
    return (
      <View style={{ height: u * HEADER, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: u * 3 }}>
        <Label u={u} size={5} align={align} ellipsis style={{ ...styles.title, ...glow }}>
          {driveTitle(t, drive)}
        </Label>
        <Label u={u} size={3.4} align={align} style={{ ...styles.headerDate, ...glow }}>
          {fmt.date(drive.startedAt)}
        </Label>
      </View>
    );
  }
  const title = (
    <Label key="title" u={u} size={5} align={align} ellipsis style={{ ...styles.title, ...glow }}>
      {driveTitle(t, drive)}
    </Label>
  );
  const date = (
    <Label key="date" u={u} size={3.4} align={align} style={{ ...styles.headerDate, ...glow }}>
      {fmt.date(drive.startedAt)}
    </Label>
  );
  return (
    <View style={[styles.between, { height: u * HEADER, gap: u * 3 }]}>
      {align === 'right' ? [date, title] : [title, date]}
    </View>
  );
}

function Brand({ u, ink }: { u: number; ink?: boolean }) {
  return (
    <View style={[styles.brand, { right: u * PAD, bottom: u * 1.8, gap: u * 1.2 }]}>
      <View style={{ width: u * 4, height: u * 0.7, borderRadius: u, backgroundColor: colors.accent }} />
      <Label u={u} size={2.4} ink={ink}>
        DriveLog
      </Label>
    </View>
  );
}

/** 투명 배경의 필름 다이어리. 크림 프레임은 그대로 두고 사진 자리만 뚫는다. */
function FilmFrame({
  width,
  height,
  hole,
  radius: r,
}: {
  width: number;
  height: number;
  hole: { x: number; y: number; width: number; height: number };
  radius: number;
}) {
  const { x, y, width: w, height: h } = hole;
  const arc = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  const cutout = `M${x + r} ${y}h${w - r * 2}${arc(r, r)}v${h - r * 2}${arc(-r, r)}h${r * 2 - w}${arc(-r, -r)}v${r * 2 - h}${arc(r, -r)}Z`;
  return (
    // 카드 크기가 소수라 반올림되면 가장자리가 비칠 수 있어 조금 넘치게 그린다
    <Svg width={width + 2} height={height + 2} style={styles.shade}>
      <Path d={`M0 0H${width + 2}V${height + 2}H0Z${cutout}`} fill={colors.cream} fillRule="evenodd" />
    </Svg>
  );
}

/** 크림색 여백에 일기처럼 적는 제목·날짜·지표. 위치 옵션으로 위·가운데 띠·아래에 둔다. */
function FilmCaption({
  drive,
  metrics,
  u,
  options,
  align,
}: {
  drive: Drive;
  metrics: MetricItem[];
  u: number;
  options: ShareCardOptions;
  align: Exclude<CardAlign, 'default'>;
}) {
  const { t, fmt } = useI18n();
  const place =
    options.position === 'top'
      ? { top: 0 }
      : options.position === 'center'
        ? { top: '50%' as const, marginTop: (-u * CAPTION) / 2, backgroundColor: colors.cream }
        : { bottom: 0 };
  return (
    <View style={[styles.caption, place, { height: u * CAPTION, paddingHorizontal: u * PAD, gap: u * 4 }]}>
      <View style={{ flex: 1, gap: u * 1.6 }}>
        {options.showTitle && (
          <View style={{ alignItems: alignItemsOf(align) }}>
            <Label u={u} size={6} ink align={align} ellipsis style={styles.title}>
              {driveTitle(t, drive)}
            </Label>
            <Label u={u} size={3} ink align={align}>
              {fmt.date(drive.startedAt)}
            </Label>
          </View>
        )}
        <View style={{ flexDirection: 'row' }}>
          {metrics.map((m) => (
            <Cell key={m.key} item={m} u={u} size={metrics.length > 3 ? 5 : 6} ink align={align} />
          ))}
        </View>
      </View>
      <RouteView route={drive.route} width={u * 20} height={u * 20} strokeWidth={u * 0.9} color={colors.accent} onLight />
      {options.showBrand && <Brand u={u} ink />}
    </View>
  );
}

function RouteBody({ drive, metrics, u, width, height, options, align }: BodyProps) {
  const routeTone = useRouteTone(ROUTE);
  const route = (h: number) => (
    <RouteView route={drive.route} width={width} height={Math.max(h, 0)} strokeWidth={u * 1.4} {...routeTone} />
  );
  const block = <HeroAndRow metrics={metrics} u={u} align={align} />;
  if (options.position === 'top') {
    return (
      <View style={styles.fillBetween}>
        {block}
        {route(height - u * 36)}
      </View>
    );
  }
  if (options.position === 'center') {
    return (
      <View style={styles.fill}>
        <View style={{ flex: 1, justifyContent: 'center' }}>{route((height - u * 38) / 2)}</View>
        {block}
        <View style={{ flex: 1 }} />
      </View>
    );
  }
  return (
    <View style={styles.fillBetween}>
      {route(height - u * 36)}
      {block}
    </View>
  );
}

function MinimalBody({ drive, metrics, u, options, align }: BodyProps) {
  const justify = justifyOf(options.position, 'flex-end');
  const routeTone = useRouteTone(ROUTE);
  const value = metrics[0] ? <Value item={metrics[0]} u={u} size={15} align={align} /> : null;
  const route = <RouteView route={drive.route} width={u * 24} height={u * 24} strokeWidth={u * 0.9} {...routeTone} />;
  if (align === 'center') {
    return (
      <View style={[styles.fill, { alignItems: 'center', justifyContent: justify, gap: u * 3 }]}>
        {value}
        {route}
      </View>
    );
  }
  return (
    <View
      style={[
        styles.fill,
        {
          flexDirection: align === 'right' ? 'row-reverse' : 'row',
          justifyContent: 'space-between',
          alignItems: justify === 'center' ? 'center' : justify,
        },
      ]}>
      <View style={{ flex: 1, alignItems: alignItemsOf(align) }}>{value}</View>
      {route}
    </View>
  );
}

/** 가운데에 큰 숫자를 쌓고 아래에 경로 */
function BigBody({ drive, metrics, u, width, height, options, align }: BodyProps) {
  const grouped = options.position !== 'default';
  const routeTone = useRouteTone(ROUTE);
  const sizes = bigSizes(metrics.length, height / u);
  const size = sizes.value;
  const routeHeight = grouped
    ? sizes.route * u
    : Math.max(0, Math.min(u * 60, height - metrics.length * u * (size * 1.25 + 6) - u * 6));
  return (
    <View
      style={[
        styles.fill,
        options.position === 'default'
          ? { alignItems: alignItemsOf(align), justifyContent: 'space-evenly' }
          : { alignItems: alignItemsOf(align), justifyContent: justifyOf(options.position, 'center'), gap: u * sizes.gap },
      ]}>
      {metrics.map((m) => (
        <View key={m.key} style={{ alignItems: alignItemsOf(align) }}>
          <Label u={u} size={3.6} align={align}>
            {m.label}
          </Label>
          <Value item={m} u={u} size={size} align={align} />
        </View>
      ))}
      <View style={{ alignSelf: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start' }}>
        <RouteView route={drive.route} width={width * 0.7} height={routeHeight} strokeWidth={u * 1.3} {...routeTone} />
      </View>
    </View>
  );
}

/** 속도별 색 경로와 한 줄 지표. 지표 띠의 자리를 위치 옵션으로 옮긴다. */
function StripBody({ drive, metrics, u, width, height, options, align }: BodyProps) {
  const routeTone = useRouteTone();
  const ink = use(CardTone) === 'black';
  const strip = (
    <View style={[styles.line, ink && styles.inkLine, { flexDirection: 'row', paddingTop: u * 2.5, marginBottom: u * 1.5 }]}>
      {metrics.map((m) => (
        <Cell key={m.key} item={m} u={u} size={metrics.length > 3 ? 5.4 : 7} align={align} />
      ))}
    </View>
  );
  const route = (h: number) => <RouteView route={drive.route} width={width} height={h} strokeWidth={u * 1.4} {...routeTone} />;
  if (options.position === 'top') {
    return (
      <View style={styles.fillBetween}>
        {strip}
        {route(height - u * 20)}
      </View>
    );
  }
  if (options.position === 'center') {
    return (
      <View style={styles.fill}>
        <View style={{ flex: 1, justifyContent: 'center' }}>{route((height - u * 20) / 2)}</View>
        {strip}
        <View style={{ flex: 1 }} />
      </View>
    );
  }
  return (
    <View style={styles.fillBetween}>
      {route(height - u * 20)}
      {strip}
    </View>
  );
}

const RING_BARS = 90;

/** 출발(12시)부터 시계 방향으로, 막대가 길수록 빨랐던 구간인 고리 */
function RingBody({ drive, metrics, u, width, height, options, align }: BodyProps) {
  const [hero, ...rest] = metrics;
  const size = ringSizes(metrics.length, height / u).size * u;
  const c = size / 2;
  const inner = size * 0.33;
  const bars = speedProfile(drive.route, RING_BARS);
  return (
    <View
      style={[
        styles.fill,
        options.position === 'default'
          ? { alignItems: alignItemsOf(align), justifyContent: 'space-evenly' }
          : { alignItems: alignItemsOf(align), justifyContent: justifyOf(options.position, 'center'), gap: u * 4 },
      ]}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          {bars.map((v, i) => {
            const a = (i / RING_BARS) * 2 * Math.PI;
            const outer = inner + size * (0.02 + 0.14 * v);
            return (
              <Line
                key={i}
                x1={c + inner * Math.sin(a)}
                y1={c - inner * Math.cos(a)}
                x2={c + outer * Math.sin(a)}
                y2={c - outer * Math.cos(a)}
                stroke={SPEED_RAMP[Math.min(SPEED_RAMP.length - 1, Math.floor(v * SPEED_RAMP.length))]}
                strokeWidth={size * 0.012}
                strokeLinecap="round"
              />
            );
          })}
        </Svg>
        {hero && (
          <View style={{ width: inner * 1.7, alignItems: 'center' }}>
            <Label u={u} size={3.2}>
              {hero.label}
            </Label>
            <Value item={hero} u={u} size={12} />
          </View>
        )}
      </View>
      {rest.length > 0 && (
        <View style={{ flexDirection: 'row' }}>
          {rest.map((m) => (
            <Cell key={m.key} item={m} u={u} size={6} align={align} />
          ))}
        </View>
      )}
    </View>
  );
}

/** 속도 그래프와 지표 표를 담은 계기판 */
function TelemetryBody({ drive, metrics, u, width, options, align }: BodyProps) {
  const inner = width - u * 8;
  const h = u * 22;
  const profile = speedProfile(drive.route, 120);
  const xy = profile.map((v, i) => ({ x: (i / (profile.length - 1)) * inner, y: h - v * h * 0.92 }));
  return (
    <View style={[styles.fill, { justifyContent: justifyOf(options.position, 'flex-end') }]}>
      <Panel u={u}>
        <Svg width={inner} height={h}>
          {[0.08, 0.38, 0.69].map((y) => (
            <Line key={y} x1={0} x2={inner} y1={h * y} y2={h * y} stroke="#fff" strokeOpacity={0.15} strokeWidth={u * 0.2} />
          ))}
          {xy.length > 1 && (
            <>
              <Path d={`${toPath(xy)}L${inner} ${h}L0 ${h}Z`} fill={colors.accent} fillOpacity={0.2} />
              <Path d={toPath(xy)} stroke={colors.accent} strokeWidth={u * 0.7} strokeLinejoin="round" fill="none" />
            </>
          )}
        </Svg>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: u * 2.5, marginTop: u * 3 }}>
          {metrics.map((m) => (
            <View key={m.key} style={{ width: '33.3%', flexDirection: 'row' }}>
              <Cell item={m} u={u} size={5.6} align={align} />
            </View>
          ))}
        </View>
      </Panel>
    </View>
  );
}

/** 지표를 많이 담는 표. 자리가 남으면 경로를 함께 그린다. */
function SheetBody({ drive, metrics, u, width, height, options, align }: BodyProps) {
  const routeTone = useRouteTone();
  const routeHeight = height - u * (metrics.length * 7.4 + 12);
  const route = routeHeight > u * 16 && (
    <View style={{ justifyContent: 'center', alignItems: 'center', flex: options.position === 'center' ? undefined : 1 }}>
      <RouteView route={drive.route} width={width} height={Math.min(routeHeight, u * 80)} strokeWidth={u * 1.2} {...routeTone} />
    </View>
  );
  const panel = (
    <Panel u={u}>
      {metrics.map((m, i) => (
        <View key={m.key} style={[styles.between, i > 0 && styles.line, { height: u * 7.4 }]}>
          <Label u={u} size={3.4} align={align}>
            {m.label}
          </Label>
          <Value item={m} u={u} size={5} align={align} />
        </View>
      ))}
    </Panel>
  );
  if (options.position === 'top') {
    return (
      <View style={styles.fill}>
        {panel}
        {route}
      </View>
    );
  }
  if (options.position === 'center') {
    return (
      <View style={[styles.fill, { justifyContent: 'center', gap: u * 3 }]}>
        {route}
        {panel}
      </View>
    );
  }
  return (
    <View style={[styles.fill, { justifyContent: 'flex-end' }]}>
      {route}
      {panel}
    </View>
  );
}

/** 센터 스택: 작은 이름표 위 큰 숫자, 가운데에 쌓고 아래에 얇은 경로와 브랜드 */
function CenterStackBody({ drive, metrics, u, width, height, options, align, onMapLoad }: BodyProps) {
  const tone = useTextTone(u);
  const routeTone = useRouteTone(colors.accent);
  const showRoute = options.routeStyle !== 'off';
  const showMap = options.routeStyle === 'map' && canShowMap;
  const k = stackSizes(metrics.length, height / u, { route: showRoute, brand: options.showBrand, map: showMap }).scale;
  return (
    <View
      style={[
        styles.fill,
        { alignItems: alignItemsOf(align), justifyContent: justifyOf(options.position, 'center'), gap: u * STACK.gap * k },
      ]}>
      {metrics.map((m) => (
        <View key={m.key} style={{ alignItems: alignItemsOf(align) }}>
          <Label u={u} size={STACK.label * k} align={align}>
            {m.label}
          </Label>
          <Value item={m} u={u} size={STACK.value * k} align={align} />
        </View>
      ))}
      {showRoute && (
        <RouteWithMap
          route={drive.route}
          width={showMap ? u * STACK.map.w : width * 0.42 * k}
          height={showMap ? u * STACK.map.h : u * STACK.route * k}
          strokeWidth={u * 0.9}
          color={routeTone.color ?? colors.accent}
          onLight={routeTone.onLight}
          outline={routeTone.outline}
          style={options.routeStyle}
          onMapLoad={onMapLoad}
        />
      )}
      {options.showBrand && (
        <CardText u={u} style={[styles.brandWord, tone, { fontSize: u * STACK.brand * k }]}>
          DriveLog
        </CardText>
      )}
    </View>
  );
}

/** 기록 스티커: 경로선, 가장 큰 첫 지표, 나머지 지표 한 줄, 브랜드를 위쪽에 모으고 아래는 비워 둔다 */
function RecordBody({ drive, metrics, u, height, options, align }: BodyProps) {
  const { t, fmt } = useI18n();
  const tone = useTextTone(u);
  const routeTone = useRouteTone(colors.accent);
  const [hero, ...rest] = metrics;
  const showRoute = options.routeStyle !== 'off' && drive.route.length > 1;
  const { scale: k, routeHeight } = recordSizes(height / u + PAD * 2, {
    count: metrics.length,
    aspect: routeAspect(drive.route),
    title: options.showTitle,
    route: showRoute,
    brand: options.showBrand,
  });
  return (
    <View
      style={[
        styles.fill,
        { alignItems: alignItemsOf(align), justifyContent: justifyOf(options.position, 'flex-start'), gap: u * RECORD.gap * k },
      ]}>
      {options.showTitle && (
        <Label u={u} size={RECORD.title * k} align={align} ellipsis>
          {`${driveTitle(t, drive)} · ${fmt.date(drive.startedAt)}`}
        </Label>
      )}
      {showRoute && (
        <RouteView
          route={drive.route}
          width={u * RECORD.routeWidth}
          height={u * routeHeight}
          strokeWidth={u * 1.1}
          {...routeTone}
        />
      )}
      {hero && (
        <View style={{ alignItems: alignItemsOf(align) }}>
          <Label u={u} size={RECORD.label * k} align={align} style={{ letterSpacing: u * 0.5 }}>
            {hero.label}
          </Label>
          <CardText
            u={u}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.condensed, tone, { fontSize: u * RECORD.value * k, letterSpacing: -u * 0.5 * k, textAlign: align }]}>
            {hero.value}
            {hero.unit ? <Text style={{ fontSize: u * RECORD.value * 0.4 * k, letterSpacing: 0 }}> {hero.unit}</Text> : null}
          </CardText>
        </View>
      )}
      {rest.length > 0 && (
        <View style={{ flexDirection: 'row', gap: u * 6 }}>
          {rest.map((m) => (
            <View key={m.key} style={{ flexShrink: 1, alignItems: alignItemsOf(align) }}>
              <Label u={u} size={RECORD.gridLabel * k} align={align}>
                {m.label}
              </Label>
              <Value item={m} u={u} size={RECORD.gridValue * k} align={align} />
            </View>
          ))}
        </View>
      )}
      {options.showBrand && (
        <CardText u={u} style={[styles.brandWord, tone, { fontSize: u * RECORD.brand * k }]}>
          Drive<Text style={{ color: colors.accent }}>Log</Text>
        </CardText>
      )}
    </View>
  );
}

/** 하단 바: 사진이 주인공이고 지표는 아래 한 줄, 브랜드는 오른쪽 위 */
function BottomBarBody({ metrics, u, options, align }: BodyProps) {
  const tone = useTextTone(u);
  return (
    <View style={styles.fillBetween}>
      <View style={{ alignItems: 'flex-end', minHeight: u * 5 }}>
        {options.showBrand && (
          <CardText u={u} style={[styles.brandWord, tone, { fontSize: u * 4.4 }]}>
            DriveLog
          </CardText>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: u * 3, paddingBottom: u * 2 }}>
        {metrics.map((m) => (
          <View key={m.key} style={{ flex: 1, alignItems: alignItemsOf(align) }}>
            <Label u={u} size={2.8} align={align}>
              {m.label}
            </Label>
            <CardText
              u={u}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.condensed, tone, { fontSize: u * 8.5, textAlign: align }]}>
              {m.value}
              {m.unit ? <Text style={{ fontSize: u * 4 }}> {m.unit}</Text> : null}
            </CardText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** 에디토리얼: 거대한 첫 지표와 작은 지표 격자. 사진이 있으면 검은 글자가 기본이고, 색은 바꿀 수 있다. */
function EditorialBody({ metrics, u, hasPhoto, options, align }: BodyProps) {
  const [hero, ...rest] = metrics;
  const tone = useTextTone(u);
  const sticker = use(CardTone) !== 'card';
  const ink = editorialColor(options, hasPhoto) === 'black';
  const textShadow = sticker ? tone : ink ? inkGlow(u) : shadow(u);
  const color = sticker ? tone.color : ink ? colors.ink : colors.text;
  return (
    <View
      style={[
        styles.fill,
        { gap: u * 6, paddingTop: u * 4 },
      ]}>
      {hero && (
        <View style={{ alignItems: alignItemsOf(align) }}>
          <CardText
            u={u}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.condensed, textShadow, { color, fontSize: u * 24, textAlign: align }]}>
            {hero.value}
          </CardText>
          <CardText
            u={u}
            style={[styles.label, textShadow, { color, fontSize: u * 3.6, textAlign: align, opacity: 0.75 }]}>
            {hero.unit ? `${hero.label} · ${hero.unit}` : hero.label}
          </CardText>
        </View>
      )}
      {rest.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: u * 4 }}>
          {rest.map((m) => (
            <View key={m.key} style={{ width: '33.3%', alignItems: alignItemsOf(align) }}>
              <CardText
                u={u}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.bold, textShadow, { color, fontSize: u * 6, textAlign: align }]}>
                {m.value}
                {m.unit ? <Text style={{ fontSize: u * 3.4 }}> {m.unit}</Text> : null}
              </CardText>
              <CardText
                u={u}
                numberOfLines={1}
                style={[styles.label, textShadow, { color, fontSize: u * 2.8, textAlign: align, opacity: 0.7 }]}>
                {m.label}
              </CardText>
            </View>
          ))}
        </View>
      )}
      <View style={{ flex: 1 }} />
      {options.showBrand && (
        <CardText
          u={u}
          style={[styles.brandWord, textShadow, { color, fontSize: u * 3.6, textAlign: align }]}>
          DriveLog
        </CardText>
      )}
    </View>
  );
}

const FONT_STYLES: Record<ElementFontKey, TextStyle> = {
  sans: { fontFamily: fonts.semiBold },
  serif: { fontFamily: fonts.serif },
  thin: { fontFamily: fonts.light, letterSpacing: 1.5 },
  heavy: { fontFamily: fonts.extraBold, letterSpacing: -0.5 },
};

/**
 * 자유 배치 요소 하나. 상자는 글자 크기에 맞고, 정렬 기준점(x)과 세로 중심(y)에 놓인다.
 * 실제 크기를 알려 선택 상자와 스냅이 같은 값을 쓰게 한다. 선택 표시는 캡처 밖에 그린다.
 */
function FreeElementView({
  id,
  element,
  width,
  height,
  onSize,
  children,
}: {
  id: string;
  element: FreeElement;
  width: number;
  height: number;
  onSize?: (id: string, size: ElementSize) => void;
  children: ReactNode;
}) {
  if (element.hidden) return null;
  const shift = element.align === 'left' ? 0 : element.align === 'right' ? 1 : 0.5;
  const measure = (e: LayoutChangeEvent) =>
    onSize?.(id, { w: e.nativeEvent.layout.width / width, h: e.nativeEvent.layout.height / height });
  return (
    // 가로세로로 카드만 한 틀을 기준점에 맞춰 두면, 글자 폭을 몰라도 정렬대로 놓인다
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (element.x - shift) * width,
        top: (element.y - 0.5) * height,
        width,
        height,
        opacity: element.opacity,
        alignItems: alignItemsOf(element.align),
        justifyContent: 'center',
      }}>
      <View onLayout={measure} style={{ maxWidth: width * 0.84, alignItems: alignItemsOf(element.align) }}>
        {children}
      </View>
    </View>
  );
}

function FreeLayer({
  drive,
  metrics,
  template,
  options,
  width,
  height,
  onMapLoad,
  onElementSize,
}: {
  drive: Drive;
  metrics: MetricItem[];
  template?: FreeTemplate;
  options: ShareCardOptions;
  width: number;
  height: number;
  onMapLoad?: (loaded: boolean) => void;
  onElementSize?: (id: string, size: ElementSize) => void;
}) {
  const { t, fmt } = useI18n();
  const u = width / 100;
  if (!template) return null;
  const el = (id: string) => template.elements[id];
  const textStyle = (e: FreeElement, size: number): TextStyle => ({
    ...(options.background === 'transparent'
      ? toneStyle(e.color === 'black' ? 'black' : 'white', u)
      : e.color === 'black'
        ? inkGlow(u)
        : shadow(u)),
    ...FONT_STYLES[e.font],
    color: ELEMENT_COLORS[e.color],
    fontSize: u * size * e.scale,
    textAlign: e.align,
    includeFontPadding: false,
  });
  const box = { width, height, onSize: onElementSize };
  const title = el('title');
  const route = el('route');
  const brand = el('brand');
  return (
    <View style={StyleSheet.absoluteFill}>
      {options.showTitle && title && (
        <FreeElementView id="title" element={title} {...box}>
          <CardText u={u} numberOfLines={1} style={textStyle(title, 6)}>
            {driveTitle(t, drive)}
          </CardText>
          <CardText u={u} style={[textStyle(title, 3.2), { opacity: 0.85 }]}>
            {fmt.date(drive.startedAt)}
          </CardText>
        </FreeElementView>
      )}
      {metrics.map((m) => {
        const e = el(metricElementId(m.key));
        if (!e) return null;
        return (
          <FreeElementView key={m.key} id={metricElementId(m.key)} element={e} {...box}>
            <CardText u={u} numberOfLines={1} style={[textStyle(e, 3.2), { opacity: 0.85 }]}>
              {m.label}
            </CardText>
            <CardText u={u} numberOfLines={1} adjustsFontSizeToFit style={textStyle(e, 10)}>
              {m.value}
              {m.unit ? <Text style={{ fontSize: u * 4.5 * e.scale }}> {m.unit}</Text> : null}
            </CardText>
          </FreeElementView>
        );
      })}
      {route && options.routeStyle !== 'off' && (
        <FreeElementView id="route" element={{ ...route, opacity: 1 }} {...box}>
          <RouteWithMap
            route={drive.route}
            width={u * ROUTE_BOX.w * route.scale}
            height={u * ROUTE_BOX.h * route.scale}
            strokeWidth={u * 1.1}
            color={ELEMENT_COLORS[route.color]}
            onLight={route.color === 'black'}
            outline={options.background !== 'transparent'}
            style={options.routeStyle}
            lineOpacity={route.opacity}
            onMapLoad={onMapLoad}
          />
        </FreeElementView>
      )}
      {options.showBrand && brand && (
        <FreeElementView id="brand" element={brand} {...box}>
          <CardText u={u} style={[textStyle(brand, 4.2), { letterSpacing: u * 0.6 }]}>
            Drive{brand.accentLog ? <Text style={{ color: colors.accent }}>Log</Text> : 'Log'}
          </CardText>
        </FreeElementView>
      )}
    </View>
  );
}

/** 옅은 지도 불투명도. 지도에 적힌 저작권 표시가 읽히는 만큼은 남긴다. */
const FAINT_MAP_OPACITY = 0.7;

const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#242f3e' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a9b4c2' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1a222e' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#24433f' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#46536a' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#17305a' }] },
];

/**
 * 경로선, 또는 그 뒤에 옅은 지도를 깐 경로.
 * 지도는 기본 꺼짐이고 사용자가 켤 때만 나온다. 지도를 쓸 수 없으면 경로만 그린다.
 * 지도 저작권 표시는 지도 자체가 그리므로 가리지 않는다.
 */
function RouteWithMap({
  route,
  width,
  height,
  strokeWidth,
  color,
  onLight,
  outline,
  style,
  lineOpacity,
  onMapLoad,
}: {
  route: RoutePoint[];
  width: number;
  height: number;
  strokeWidth: number;
  color: string;
  onLight?: boolean;
  outline?: boolean;
  style: RouteStyle;
  /** 경로선에만 적용한다. 지도까지 옅어지면 저작권 표시를 읽을 수 없다. */
  lineOpacity?: number;
  onMapLoad?: (loaded: boolean) => void;
}) {
  const showMap = style === 'map' && canShowMap && route.length > 1;
  // 경로선이 지도 아래쪽의 저작권 표시를 덮지 않게 그 위에만 그린다
  const routeHeight = height - (showMap ? MAP_FOOTER : 0);
  return (
    <View style={{ width, height }}>
      {showMap && (
        // initialRegion은 처음 한 번만 적용된다. 크기가 바뀌면 새로 만들어 경로선과 도로를 맞춘다.
        <FaintMap
          key={`${Math.round(width)}x${Math.round(height)}`}
          route={route}
          width={width}
          height={height}
          padding={strokeWidth * 2}
          onLoad={onMapLoad}
        />
      )}
      <View style={{ opacity: lineOpacity }}>
        <RouteView route={route} width={width} height={routeHeight} strokeWidth={strokeWidth} color={color} onLight={onLight} outline={outline} />
      </View>
    </View>
  );
}

/** 지도 회사 로고와 법적 정보가 놓이는 높이 */
const MAP_FOOTER = 26;

/** Apple 지도는 다 그려졌는지 알려주지 않아 이만큼 기다린다 */
const APPLE_MAP_SETTLE_MS = 1500;

function FaintMap({
  route,
  width,
  height,
  padding,
  onLoad,
}: {
  route: RoutePoint[];
  width: number;
  height: number;
  padding: number;
  onLoad?: (loaded: boolean) => void;
}) {
  useEffect(() => {
    onLoad?.(false);
    if (Platform.OS !== 'ios') return;
    const timer = setTimeout(() => onLoad?.(true), APPLE_MAP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [onLoad]);

  return (
    <MapView
      onMapLoaded={() => onLoad?.(true)}
      style={[StyleSheet.absoluteFill, { opacity: FAINT_MAP_OPACITY, borderRadius: height * 0.08 }]}
      pointerEvents="none"
      initialRegion={withMapFooter(routeMapRegion(route, width, height - MAP_FOOTER, padding), height - MAP_FOOTER, MAP_FOOTER)}
      liteMode={Platform.OS === 'android'}
      userInterfaceStyle="dark"
      // Android 간이 지도는 userInterfaceStyle을 따르지 않아 색을 직접 지정한다
      customMapStyle={Platform.OS === 'android' ? DARK_MAP_STYLE : undefined}
      rotateEnabled={false}
      pitchEnabled={false}
      scrollEnabled={false}
      zoomEnabled={false}
      showsBuildings={false}
      showsTraffic={false}
      showsIndoors={false}
      showsPointsOfInterests={false}
      showsCompass={false}
      showsScale={false}
      toolbarEnabled={false}
    />
  );
}

const BODIES: Record<LayoutKey, (props: BodyProps) => ReactNode> = {
  record: RecordBody,
  centerStack: CenterStackBody,
  bottomBar: BottomBarBody,
  editorial: EditorialBody,
  free: () => null, // FreeLayer가 대신 그린다
  bottom: () => null, // FilmCaption이 대신 그린다
  route: RouteBody,
  minimal: MinimalBody,
  big: BigBody,
  strip: StripBody,
  ring: RingBody,
  telemetry: TelemetryBody,
  sheet: SheetBody,
};

function HeroAndRow({
  metrics,
  u,
  align,
}: {
  metrics: MetricItem[];
  u: number;
  align: Exclude<CardAlign, 'default'>;
}) {
  const [hero, ...rest] = metrics;
  return (
    <View style={{ gap: u * 2, flexShrink: 1, alignItems: alignItemsOf(align) }}>
      {hero && (
        <View style={{ alignItems: alignItemsOf(align) }}>
          <Label u={u} size={3} align={align}>
            {hero.label}
          </Label>
          <Value item={hero} u={u} size={15} align={align} />
        </View>
      )}
      {rest.length > 0 && (
        <View
          style={{
            flexDirection: 'row',
            gap: u * 4,
            alignSelf: 'stretch',
            justifyContent: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start',
          }}>
          {rest.map((m) => (
            <View key={m.key} style={{ flexShrink: 1, alignItems: alignItemsOf(align) }}>
              <Label u={u} size={3} align={align}>
                {m.label}
              </Label>
              <Value item={m} u={u} size={6} align={align} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

type CellProps = {
  item: MetricItem;
  u: number;
  size: number;
  align?: Exclude<CardAlign, 'default'>;
  ink?: boolean;
};

function Cell({ item, u, size, align = 'left', ink }: CellProps) {
  return (
    <View style={{ flex: 1, paddingRight: align === 'left' ? u * 1.5 : 0, alignItems: alignItemsOf(align) }}>
      <Label u={u} size={2.8} ink={ink} align={align}>
        {item.label}
      </Label>
      <Value item={item} u={u} size={size} ink={ink} align={align} />
    </View>
  );
}

const Panel = ({ u, children }: { u: number; children: ReactNode }) => (
  <View style={[styles.panel, { borderRadius: u * 3, padding: u * 4, marginBottom: u * 1.5 }]}>
    {/* 패널은 투명 배경에서도 어두운 바탕이 남아 글자를 밝게 유지한다 */}
    <CardTone value="card">
      <ShadowRoom value={false}>{children}</ShadowRoom>
    </CardTone>
  </View>
);

/** ink: 크림색 종이 위에 쓰는 어두운 글자 */
type LabelProps = {
  u: number;
  size: number;
  ink?: boolean;
  align?: Exclude<CardAlign, 'default'>;
  /** 넘칠 때 글자를 줄이지 않고 끝을 …로 자른다 */
  ellipsis?: boolean;
  style?: TextStyle;
  children: ReactNode;
};

function Label({ u, size, ink, align = 'left', ellipsis, style, children }: LabelProps) {
  const tone = useTextTone(u);
  return (
    <CardText
      u={u}
      numberOfLines={1}
      adjustsFontSizeToFit={!ellipsis}
      style={[styles.label, ink ? styles.ink : tone, { fontSize: u * size, textAlign: align }, style]}>
      {children}
    </CardText>
  );
}

function Value({ item, u, size, ink, align = 'left' }: CellProps) {
  const tone = useTextTone(u);
  return (
    <CardText
      u={u}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={[styles.bold, ink ? styles.ink : tone, { fontSize: u * size, textAlign: align }]}>
      {item.value}
      {item.unit ? <Text style={{ fontSize: u * Math.max(size * 0.45, 2.8) }}> {item.unit}</Text> : null}
    </CardText>
  );
}

const shadow = (u: number): TextStyle => ({
  textShadowColor: 'rgba(0,0,0,0.5)',
  textShadowRadius: u * 1.5,
  textShadowOffset: { width: 0, height: 0 },
});

/** 검은 글자가 사진에 묻히지 않게 하는 밝은 번짐 */
const inkGlow = (u: number): TextStyle => ({
  color: colors.ink,
  textShadowColor: 'rgba(255,255,255,0.35)',
  textShadowRadius: u * 1.2,
  textShadowOffset: { width: 0, height: 0 },
});

const styles = StyleSheet.create({
  shade: { position: 'absolute', top: 0, left: 0 },
  caption: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
  fillBetween: { flex: 1, justifyContent: 'space-between' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
  inkLine: { borderColor: 'rgba(43,33,24,0.35)' },
  panel: { backgroundColor: 'rgba(24,17,27,0.72)' },
  brand: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  // Android는 글자 위아래에 여백을 더 넣어 iOS보다 자리를 차지한다
  bold: { color: colors.text, fontFamily: fonts.extraBold, fontVariant: ['tabular-nums'], includeFontPadding: false },
  label: { color: 'rgba(255,247,234,0.88)', fontFamily: fonts.semiBold, includeFontPadding: false },
  ink: { color: colors.ink },
  // 제목이 길어도 날짜는 밀려나지 않고, 제목만 줄어든다
  title: { fontFamily: fonts.display, letterSpacing: -0.4, flexShrink: 1 },
  headerDate: { flexShrink: 0 },
  brandWord: { color: colors.text, fontFamily: fonts.extraBold, letterSpacing: -0.3, includeFontPadding: false },
  condensed: {
    color: colors.text,
    fontFamily: fonts.extraBold,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
});
