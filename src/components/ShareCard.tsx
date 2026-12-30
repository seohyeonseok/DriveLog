import type { ComponentRef, ReactNode, Ref } from 'react';
import { Image, StyleSheet, Text, View, type TextStyle } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import type { Drive } from '@/lib/db';
import type { MetricItem } from '@/lib/driveMetrics';
import { driveTitle, useI18n, type TranslationKey } from '@/lib/i18n';
import { speedProfile, toPath } from '@/lib/route';
import { colors, fonts, SPEED_RAMP } from '@/theme';

import { DriveCover } from './DriveCover';
import { RouteView } from './RouteView';

/** value = 가로/세로 */
export const RATIOS = { '4:5': 4 / 5, '1:1': 1, '9:16': 9 / 16 } as const;
export type RatioKey = keyof typeof RATIOS;

type Shade = [number, number, number];

/** max: 들어가는 지표 수, shade·skyShade: 사진·하늘 위를 어둡게 덮는 정도(위, 1/3 지점, 아래) */
export const LAYOUTS = {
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

type Props = {
  ref?: Ref<ComponentRef<typeof View>>;
  drive: Drive;
  photoUri: string | null;
  metrics: MetricItem[];
  layout: LayoutKey;
  width: number;
  height: number;
  onPhotoLoad: () => void;
};

/** u = 카드 폭의 1/100. 모든 크기를 여기에 비례시켜 미리보기와 결과물이 같게 한다. */
type BodyProps = { drive: Drive; metrics: MetricItem[]; u: number; width: number; height: number };

/** 노을 하늘과 사진 위에서 모두 보이는 경로 색 */
const ROUTE = colors.cream;

const PAD = 6;
const HEADER = 6;

/** 필름 다이어리 레이아웃의 크림색 테두리와 아래 글 자리 */
const FRAME = 3.2;
const CAPTION = 33;

/** 화면 미리보기이자 그대로 캡처되는 결과물 */
export function ShareCard({ ref, layout, width, height, ...props }: Props) {
  const film = layout === 'bottom';
  const { drive, metrics } = props;
  const u = width / 100;
  const Body = BODIES[layout];

  return (
    // collapsable=false: Android가 이 View를 최적화로 없애면 캡처할 수 없다
    <View
      ref={ref}
      collapsable={false}
      style={{ width, height, backgroundColor: film ? colors.cream : colors.surfaceSolid, overflow: 'hidden' }}>
      {film ? (
        <>
          <View style={{ margin: u * FRAME, borderRadius: u * 1.2, overflow: 'hidden' }}>
            <Backdrop {...props} layout={layout} width={width - u * FRAME * 2} height={height - u * (FRAME + CAPTION)} />
          </View>
          <FilmCaption drive={drive} metrics={metrics} u={u} />
        </>
      ) : (
        <>
          <Backdrop {...props} layout={layout} width={width} height={height} />
          <View style={[StyleSheet.absoluteFill, { padding: u * PAD }]}>
            <Header drive={drive} u={u} />
            <Body
              drive={drive}
              metrics={metrics}
              u={u}
              width={width - u * PAD * 2}
              height={height - u * (PAD * 2 + HEADER)}
            />
          </View>
          <Brand u={u} />
        </>
      )}
    </View>
  );
}

/** 사진, 없으면 달린 시간대의 하늘. 위에 글자가 읽히도록 어둡게 덮는다. */
function Backdrop({ drive, photoUri, layout, width, height, onPhotoLoad }: Omit<Props, 'ref' | 'metrics'>) {
  const shade = LAYOUTS[layout][photoUri ? 'shade' : 'skyShade'];
  const shadeColor = photoUri ? '#000' : colors.bg;
  return (
    <View style={{ width, height }}>
      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          style={StyleSheet.absoluteFill}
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
            <Stop offset="0" stopColor={shadeColor} stopOpacity={shade[0]} />
            <Stop offset="0.35" stopColor={shadeColor} stopOpacity={shade[1]} />
            <Stop offset="1" stopColor={shadeColor} stopOpacity={shade[2]} />
          </LinearGradient>
        </Defs>
        <Rect width={width + 2} height={height + 2} fill="url(#shade)" />
      </Svg>
    </View>
  );
}

function Header({ drive, u }: { drive: Drive; u: number }) {
  const { t, fmt } = useI18n();
  return (
    <View style={[styles.between, { height: u * HEADER }]}>
      <Label u={u} size={5} style={styles.display}>
        {driveTitle(t, drive)}
      </Label>
      <Label u={u} size={3.4}>
        {fmt.date(drive.startedAt)}
      </Label>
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

/** 크림색 여백에 일기처럼 적는 제목·날짜·지표 */
function FilmCaption({ drive, metrics, u }: { drive: Drive; metrics: MetricItem[]; u: number }) {
  const { t, fmt } = useI18n();
  return (
    <View style={[styles.caption, { height: u * CAPTION, paddingHorizontal: u * PAD, gap: u * 4 }]}>
      <View style={{ flex: 1, gap: u * 1.6 }}>
        <View>
          <Label u={u} size={6} ink style={styles.display}>
            {driveTitle(t, drive)}
          </Label>
          <Label u={u} size={3} ink>
            {fmt.date(drive.startedAt)}
          </Label>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {metrics.map((m) => (
            <Cell key={m.key} item={m} u={u} size={metrics.length > 3 ? 5 : 6} ink />
          ))}
        </View>
      </View>
      <RouteView route={drive.route} width={u * 20} height={u * 20} strokeWidth={u * 0.9} color={colors.accent} onLight />
      <Brand u={u} ink />
    </View>
  );
}

function RouteBody({ drive, metrics, u, width, height }: BodyProps) {
  return (
    <View style={styles.fillBetween}>
      <RouteView route={drive.route} width={width} height={height - u * 36} strokeWidth={u * 1.4} color={ROUTE} />
      <HeroAndRow metrics={metrics} u={u} />
    </View>
  );
}

function MinimalBody({ drive, metrics, u }: BodyProps) {
  return (
    <View style={styles.bottomRow}>
      <View style={{ flex: 1 }}>{metrics[0] && <Value item={metrics[0]} u={u} size={15} />}</View>
      <RouteView route={drive.route} width={u * 24} height={u * 24} strokeWidth={u * 0.9} color={ROUTE} />
    </View>
  );
}

/** 가운데에 큰 숫자를 쌓고 아래에 경로 */
function BigBody({ drive, metrics, u, width, height }: BodyProps) {
  // 정사각형처럼 낮은 카드에서는 숫자를 줄여 경로 자리를 남긴다
  const size = height > width * 1.1 ? 17 : 12;
  const routeHeight = Math.min(u * 60, height - metrics.length * u * (size * 1.25 + 6) - u * 6);
  return (
    <View style={[styles.fill, { alignItems: 'center', justifyContent: 'space-evenly' }]}>
      {metrics.map((m) => (
        <View key={m.key} style={{ alignItems: 'center' }}>
          <Label u={u} size={3.6}>
            {m.label}
          </Label>
          <Value item={m} u={u} size={size} />
        </View>
      ))}
      <RouteView route={drive.route} width={width * 0.7} height={routeHeight} strokeWidth={u * 1.3} color={ROUTE} />
    </View>
  );
}

/** 속도별 색 경로와 맨 아래 한 줄 지표 */
function StripBody({ drive, metrics, u, width, height }: BodyProps) {
  return (
    <View style={styles.fillBetween}>
      <RouteView route={drive.route} width={width} height={height - u * 20} strokeWidth={u * 1.4} />
      <View style={[styles.line, { flexDirection: 'row', paddingTop: u * 2.5, marginBottom: u * 1.5 }]}>
        {metrics.map((m) => (
          <Cell key={m.key} item={m} u={u} size={metrics.length > 3 ? 5.4 : 7} />
        ))}
      </View>
    </View>
  );
}

const RING_BARS = 90;

/** 출발(12시)부터 시계 방향으로, 막대가 길수록 빨랐던 구간인 고리 */
function RingBody({ drive, metrics, u, width, height }: BodyProps) {
  const [hero, ...rest] = metrics;
  const size = Math.min(width, height - u * (rest.length ? 19 : 6));
  const c = size / 2;
  const inner = size * 0.33;
  const bars = speedProfile(drive.route, RING_BARS);
  return (
    <View style={[styles.fill, { alignItems: 'center', justifyContent: 'space-evenly' }]}>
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
            <Cell key={m.key} item={m} u={u} size={6} center />
          ))}
        </View>
      )}
    </View>
  );
}

/** 속도 그래프와 지표 표를 담은 계기판 */
function TelemetryBody({ drive, metrics, u, width }: BodyProps) {
  const inner = width - u * 8;
  const h = u * 22;
  const profile = speedProfile(drive.route, 120);
  const xy = profile.map((v, i) => ({ x: (i / (profile.length - 1)) * inner, y: h - v * h * 0.92 }));
  return (
    <View style={styles.fillEnd}>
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
              <Cell item={m} u={u} size={5.6} />
            </View>
          ))}
        </View>
      </Panel>
    </View>
  );
}

/** 지표를 많이 담는 표. 자리가 남으면 위에 경로를 그린다. */
function SheetBody({ drive, metrics, u, width, height }: BodyProps) {
  const routeHeight = height - u * (metrics.length * 7.4 + 12);
  return (
    <View style={[styles.fill, { justifyContent: 'flex-end' }]}>
      {routeHeight > u * 16 && (
        <View style={[styles.fill, { justifyContent: 'center', alignItems: 'center' }]}>
          <RouteView route={drive.route} width={width} height={Math.min(routeHeight, u * 80)} strokeWidth={u * 1.2} />
        </View>
      )}
      <Panel u={u}>
        {metrics.map((m, i) => (
          <View key={m.key} style={[styles.between, i > 0 && styles.line, { height: u * 7.4 }]}>
            <Label u={u} size={3.4}>
              {m.label}
            </Label>
            <Value item={m} u={u} size={5} />
          </View>
        ))}
      </Panel>
    </View>
  );
}

const BODIES: Record<LayoutKey, (props: BodyProps) => ReactNode> = {
  bottom: () => null, // FilmCaption이 대신 그린다
  route: RouteBody,
  minimal: MinimalBody,
  big: BigBody,
  strip: StripBody,
  ring: RingBody,
  telemetry: TelemetryBody,
  sheet: SheetBody,
};

function HeroAndRow({ metrics, u }: { metrics: MetricItem[]; u: number }) {
  const [hero, ...rest] = metrics;
  return (
    <View style={{ gap: u * 2, flexShrink: 1 }}>
      {hero && (
        <View>
          <Label u={u} size={3}>
            {hero.label}
          </Label>
          <Value item={hero} u={u} size={15} />
        </View>
      )}
      {rest.length > 0 && (
        <View style={{ flexDirection: 'row', gap: u * 4 }}>
          {rest.map((m) => (
            <View key={m.key} style={{ flexShrink: 1 }}>
              <Label u={u} size={3}>
                {m.label}
              </Label>
              <Value item={m} u={u} size={6} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

type CellProps = { item: MetricItem; u: number; size: number; center?: boolean; ink?: boolean };

function Cell({ item, u, size, center, ink }: CellProps) {
  return (
    <View style={{ flex: 1, paddingRight: center ? 0 : u * 1.5, alignItems: center ? 'center' : 'flex-start' }}>
      <Label u={u} size={2.8} ink={ink}>
        {item.label}
      </Label>
      <Value item={item} u={u} size={size} ink={ink} />
    </View>
  );
}

const Panel = ({ u, children }: { u: number; children: ReactNode }) => (
  <View style={[styles.panel, { borderRadius: u * 3, padding: u * 4, marginBottom: u * 1.5 }]}>{children}</View>
);

/** ink: 크림색 종이 위에 쓰는 어두운 글자 */
type LabelProps = { u: number; size: number; ink?: boolean; style?: TextStyle; children: ReactNode };

const Label = ({ u, size, ink, style, children }: LabelProps) => (
  <Text
    allowFontScaling={false}
    numberOfLines={1}
    adjustsFontSizeToFit
    style={[styles.label, ink ? styles.ink : shadow(u), { fontSize: u * size }, style]}>
    {children}
  </Text>
);

const Value = ({ item, u, size, ink }: Omit<CellProps, 'center'>) => (
  <Text
    allowFontScaling={false}
    numberOfLines={1}
    adjustsFontSizeToFit
    style={[styles.bold, ink ? styles.ink : shadow(u), { fontSize: u * size }]}>
    {item.value}
    {item.unit ? <Text style={{ fontSize: u * Math.max(size * 0.45, 2.8) }}> {item.unit}</Text> : null}
  </Text>
);

const shadow = (u: number): TextStyle => ({
  textShadowColor: 'rgba(0,0,0,0.5)',
  textShadowRadius: u * 1.5,
  textShadowOffset: { width: 0, height: 0 },
});

const styles = StyleSheet.create({
  shade: { position: 'absolute', top: 0, left: 0 },
  caption: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
  bottomRow: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  fillEnd: { flex: 1, justifyContent: 'flex-end' },
  fillBetween: { flex: 1, justifyContent: 'space-between' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
  panel: { backgroundColor: 'rgba(24,17,27,0.72)' },
  brand: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  // Android는 글자 위아래에 여백을 더 넣어 iOS보다 자리를 차지한다
  bold: { color: colors.text, fontWeight: '800', fontVariant: ['tabular-nums'], includeFontPadding: false },
  label: { color: 'rgba(255,247,234,0.88)', fontWeight: '600', includeFontPadding: false },
  ink: { color: colors.ink },
  display: { fontFamily: fonts.display, fontWeight: 'normal' },
});
