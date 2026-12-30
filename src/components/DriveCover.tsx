import { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { dayPeriod } from '@/lib/format';
import type { RoutePoint } from '@/lib/route';
import { colors, COVER_PALETTES } from '@/theme';

import { RouteView } from './RouteView';

type Props = {
  startedAt: number;
  width: number;
  height: number;
  route?: RoutePoint[];
  routeStrokeWidth?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

/**
 * 사진이 없을 때 쓰는 시간대별 기본 커버.
 * 노을/밤 하늘, 지평선, 길 실루엣 위에 경로를 서명처럼 얹는다.
 * 공유 카드에서도 쓰므로 지도는 넣지 않고 경로 선만 그린다.
 */
export function DriveCover({
  startedAt,
  width,
  height,
  route,
  routeStrokeWidth = 4,
  style,
  children,
}: Props) {
  const palette = COVER_PALETTES[dayPeriod(startedAt)];
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const skyId = `sky${rawId}`;
  const glowId = `glow${rawId}`;
  const shadeId = `shade${rawId}`;
  const horizon = height * 0.68;
  const roadHalfTop = width * 0.035;
  const roadHalfBottom = width * 0.24;
  const center = width / 2;

  return (
    <View style={[{ width, height, overflow: 'hidden', backgroundColor: palette.sky[2] }, style]}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.sky[0]} />
            <Stop offset="0.48" stopColor={palette.sky[1]} />
            <Stop offset="1" stopColor={palette.sky[2]} />
          </LinearGradient>
          <RadialGradient id={glowId} cx="0.74" cy="0.24" r="0.42">
            <Stop offset="0" stopColor={palette.glow} stopOpacity={0.95} />
            <Stop offset="0.35" stopColor={palette.glow} stopOpacity={0.38} />
            <Stop offset="1" stopColor={palette.glow} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={shadeId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.42" stopColor="#000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000" stopOpacity={0.58} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${skyId})`} />
        <Rect width={width} height={height} fill={`url(#${glowId})`} />
        <Circle cx={width * 0.74} cy={height * 0.24} r={Math.min(width, height) * 0.075} fill={palette.glow} opacity={0.92} />
        <Path
          d={`M0 ${horizon} C ${width * 0.22} ${horizon - height * 0.05}, ${width * 0.38} ${horizon + height * 0.02}, ${width * 0.58} ${horizon - height * 0.025} C ${width * 0.76} ${horizon - height * 0.06}, ${width * 0.88} ${horizon}, ${width} ${horizon - height * 0.03} L ${width} ${height} L 0 ${height} Z`}
          fill={palette.ground}
          opacity={0.92}
        />
        <Path
          d={`M${center - roadHalfTop} ${horizon} L${center + roadHalfTop} ${horizon} L${center + roadHalfBottom} ${height} L${center - roadHalfBottom} ${height} Z`}
          fill="#17141C"
          opacity={0.88}
        />
        <Path
          d={`M${center} ${horizon + 4} L${center} ${height}`}
          stroke="#FFE8B5"
          strokeWidth={Math.max(2, width * 0.006)}
          strokeDasharray={`${height * 0.045} ${height * 0.04}`}
          opacity={0.5}
        />
        {/* 필름 그레인처럼 보이는 옅은 점들. 캡처 결과에도 같은 질감이 남는다. */}
        {Array.from({ length: 28 }, (_, i) => (
          <Circle
            key={i}
            cx={((i * 73) % 100) / 100 * width}
            cy={((i * 41) % 100) / 100 * height}
            r={width * (i % 3 === 0 ? 0.003 : 0.002)}
            fill="#FFF7EA"
            opacity={0.16}
          />
        ))}
        <Rect width={width} height={height} fill={`url(#${shadeId})`} />
      </Svg>
      {route && route.length > 1 && (
        <View style={styles.route} pointerEvents="none">
          <RouteView route={route} width={width * 0.72} height={height * 0.52} strokeWidth={routeStrokeWidth} color={colors.cream} />
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  route: {
    position: 'absolute',
    left: '14%',
    top: '12%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
