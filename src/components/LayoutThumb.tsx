import { Pressable, StyleSheet, View, type TextStyle } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { speedProfile, toPath, type RoutePoint } from '@/lib/route';
import { colors, fonts, SPEED_RAMP } from '@/theme';

import { DriveCover } from './DriveCover';
import { RouteView } from './RouteView';
import type { LayoutKey } from './ShareCard';
import { Text } from './Text';

const W = 64;
const H = 80;

type Props = {
  layout: LayoutKey;
  label: string;
  selected: boolean;
  startedAt: number;
  route: RoutePoint[];
  /** 썸네일에 적는 지표 값 세 개. 첫 값이 가장 크게 나온다. */
  values: string[];
  onPress: () => void;
};

/**
 * 레이아웃 썸네일. 이름을 읽지 않고도 고를 수 있게 레이아웃마다 다른 특징을 그린다.
 * 실제 카드를 레이아웃 수만큼 그리면 사진·지도까지 겹쳐 무거우므로 하늘 커버 위에 배치만 간략히 얹는다.
 */
export function LayoutThumb({ layout, label, selected, startedAt, route, values, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.thumb, selected && styles.selected]}>
      <DriveCover startedAt={startedAt} width={W} height={H} />
      <View style={[styles.overlay, { direction: 'ltr' }]} pointerEvents="none">
        <Sketch layout={layout} route={route} values={values} />
      </View>
      <Text numberOfLines={1} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

function Num({ children, size, style }: { children: string; size: number; style?: TextStyle }) {
  return (
    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[styles.num, { fontSize: size }, style]}>
      {children}
    </Text>
  );
}

function NumRow({ values, size, style }: { values: string[]; size: number; style?: TextStyle }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {values.map((v, i) => (
        <View key={i} style={{ flex: 1 }}>
          <Num size={size} style={style}>
            {v}
          </Num>
        </View>
      ))}
    </View>
  );
}

function Sketch({ layout, route, values }: Pick<Props, 'layout' | 'route' | 'values'>) {
  const [hero = '', ...rest] = values;
  const line = (width: number, height: number, color: string = colors.cream) => (
    <RouteView route={route} width={width} height={height} strokeWidth={1.6} color={color} />
  );
  switch (layout) {
    case 'record':
      return (
        <View style={[styles.fill, { alignItems: 'center', gap: 2 }]}>
          {line(32, 13, colors.accent)}
          <Num size={17}>{hero}</Num>
          <NumRow values={rest} size={7} style={{ textAlign: 'center' }} />
        </View>
      );
    case 'centerStack':
      return (
        <View style={[styles.fill, styles.center, { gap: 1 }]}>
          {values.map((v, i) => (
            <Num key={i} size={11}>
              {v}
            </Num>
          ))}
          {line(26, 18, colors.accent)}
        </View>
      );
    case 'big':
      return (
        <View style={[styles.fill, styles.center, { gap: 4 }]}>
          <Num size={27}>{hero}</Num>
          {line(40, 24)}
        </View>
      );
    case 'bottomBar':
      return (
        <View style={[styles.fill, { justifyContent: 'flex-end' }]}>
          <NumRow values={values} size={9} />
        </View>
      );
    case 'strip':
      return (
        <View style={[styles.fill, { justifyContent: 'space-between' }]}>
          <RouteView route={route} width={W - 12} height={46} strokeWidth={2} />
          <View style={styles.rule}>
            <NumRow values={values} size={8} />
          </View>
        </View>
      );
    case 'editorial':
      return (
        <View style={[styles.fill, { gap: 4 }]}>
          <Num size={25} style={{ letterSpacing: -1 }}>
            {hero}
          </Num>
          <NumRow values={rest} size={8} />
        </View>
      );
    case 'route':
      return (
        <View style={[styles.fill, { justifyContent: 'space-between' }]}>
          <RouteView route={route} width={W - 12} height={50} strokeWidth={2.6} color={colors.cream} />
          <Num size={13}>{hero}</Num>
        </View>
      );
    case 'minimal':
      return (
        <View style={[styles.fill, styles.minimal]}>
          <View style={{ flex: 1 }}>
            <Num size={12}>{hero}</Num>
          </View>
          {line(18, 18)}
        </View>
      );
    case 'bottom':
      return (
        <View style={StyleSheet.absoluteFill}>
          <View style={styles.filmFrame} />
          <View style={styles.filmCaption}>
            <View style={{ flex: 1 }}>
              <Num size={10} style={styles.inkNum}>
                {hero}
              </Num>
            </View>
            <RouteView route={route} width={16} height={16} strokeWidth={1.2} color={colors.accent} onLight />
          </View>
        </View>
      );
    case 'ring':
      return (
        <View style={[styles.fill, styles.center]}>
          <Ring route={route} />
          <View style={[StyleSheet.absoluteFill, styles.center, { paddingHorizontal: 21 }]}>
            <Num size={11}>{hero}</Num>
          </View>
        </View>
      );
    case 'telemetry':
      return (
        <View style={[styles.fill, { justifyContent: 'flex-end' }]}>
          <View style={styles.panel}>
            <Graph route={route} width={W - 20} height={18} />
            <NumRow values={values} size={7} />
          </View>
        </View>
      );
    case 'sheet':
      return (
        <View style={[styles.fill, { justifyContent: 'flex-end' }]}>
          <View style={styles.panel}>
            {values.map((v, i) => (
              <View key={i} style={[styles.sheetRow, i > 0 && styles.sheetLine]}>
                <View style={styles.sheetLabel} />
                <Num size={8}>{v}</Num>
              </View>
            ))}
          </View>
        </View>
      );
    case 'free':
      return (
        <View style={StyleSheet.absoluteFill}>
          <View style={[styles.freeBox, { left: 5, top: 8 }]}>
            <Num size={12}>{hero}</Num>
          </View>
          <View style={{ position: 'absolute', right: 6, top: 34 }}>
            <Num size={8}>{rest[0] ?? ''}</Num>
          </View>
          <View style={{ position: 'absolute', left: 7, bottom: 5 }}>{line(26, 22, colors.accent)}</View>
        </View>
      );
  }
}

const RING_BARS = 32;

function Ring({ route }: { route: RoutePoint[] }) {
  const size = 54;
  const c = size / 2;
  const inner = size * 0.33;
  return (
    <Svg width={size} height={size}>
      {speedProfile(route, RING_BARS).map((v, i) => {
        const a = (i / RING_BARS) * 2 * Math.PI;
        const outer = inner + size * (0.04 + 0.12 * v);
        return (
          <Line
            key={i}
            x1={c + inner * Math.sin(a)}
            y1={c - inner * Math.cos(a)}
            x2={c + outer * Math.sin(a)}
            y2={c - outer * Math.cos(a)}
            stroke={SPEED_RAMP[Math.min(SPEED_RAMP.length - 1, Math.floor(v * SPEED_RAMP.length))]}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        );
      })}
    </Svg>
  );
}

function Graph({ route, width, height }: { route: RoutePoint[]; width: number; height: number }) {
  const profile = speedProfile(route, 24);
  const xy = profile.map((v, i) => ({ x: (i / (profile.length - 1)) * width, y: height - 1 - v * (height - 2) }));
  return (
    <Svg width={width} height={height}>
      {xy.length > 1 && (
        <>
          <Path d={`${toPath(xy)}L${width} ${height}L0 ${height}Z`} fill={colors.accent} fillOpacity={0.25} />
          <Path d={toPath(xy)} stroke={colors.accent} strokeWidth={1.4} strokeLinejoin="round" fill="none" />
        </>
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  thumb: {
    width: W + 4,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
    backgroundColor: colors.surfaceSolid,
  },
  selected: { borderColor: colors.accentSoft },
  overlay: { position: 'absolute', top: 0, left: 0, width: W, height: H },
  label: {
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 10,
    textAlign: 'center',
    paddingVertical: 5,
    paddingHorizontal: 2,
  },
  fill: { flex: 1, padding: 6 },
  center: { alignItems: 'center', justifyContent: 'center' },
  num: {
    color: colors.text,
    fontFamily: fonts.extraBold,
    includeFontPadding: false,
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowRadius: 2,
  },
  inkNum: { color: colors.ink, textShadowColor: 'transparent' },
  rule: { borderTopWidth: 1, borderTopColor: 'rgba(255, 247, 234, 0.6)', paddingTop: 4 },
  minimal: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  filmFrame: { ...StyleSheet.absoluteFill, borderWidth: 3, borderColor: colors.cream },
  filmCaption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 24,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    backgroundColor: colors.cream,
  },
  panel: { gap: 3, padding: 4, borderRadius: 5, backgroundColor: colors.glass },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2 },
  sheetLine: { borderTopWidth: 0.5, borderTopColor: colors.line },
  sheetLabel: { width: 14, height: 3, borderRadius: 2, backgroundColor: colors.muted },
  freeBox: {
    position: 'absolute',
    padding: 2,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    borderRadius: 3,
  },
});
