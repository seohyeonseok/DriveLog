import { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Ellipse,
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
 * 시간대 하늘, 지평선, 길 위에 경로를 서명처럼 얹는다. 아침·낮은 밝은 파랑, 저녁은 노을, 밤은 별이 뜬다.
 * 공유 카드에서도 쓰므로 기본은 경로 선만 그린다(옅은 지도는 옵션으로 켤 때만).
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
  const road = roadPaths(width, height, horizon);

  return (
    <View style={[{ direction: 'ltr', width, height, overflow: 'hidden', backgroundColor: palette.sky[2] }, style]}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.sky[0]} />
            <Stop offset="0.48" stopColor={palette.sky[1]} />
            <Stop offset="1" stopColor={palette.sky[2]} />
          </LinearGradient>
          <RadialGradient id={glowId} cx={palette.sun.x} cy={palette.sun.y} r="0.42">
            <Stop offset="0" stopColor={palette.glow} stopOpacity={0.95} />
            <Stop offset="0.35" stopColor={palette.glow} stopOpacity={0.38} />
            <Stop offset="1" stopColor={palette.glow} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={shadeId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.42" stopColor="#000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000" stopOpacity={palette.shade} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${skyId})`} />
        <Rect width={width} height={height} fill={`url(#${glowId})`} />
        <Circle cx={width * palette.sun.x} cy={height * palette.sun.y} r={Math.min(width, height) * palette.sun.r} fill={palette.glow} opacity={0.92} />
        {palette.clouds > 0 &&
          [
            [0.2, 0.18, 0.16],
            [0.48, 0.3, 0.12],
            [0.86, 0.38, 0.14],
          ].map(([x, y, r], i) => (
            <Ellipse key={i} cx={width * x} cy={height * y} rx={width * r} ry={height * 0.035} fill="#FFFFFF" opacity={palette.clouds * 0.35} />
          ))}
        <Path
          d={`M0 ${horizon} C ${width * 0.22} ${horizon - height * 0.05}, ${width * 0.38} ${horizon + height * 0.02}, ${width * 0.58} ${horizon - height * 0.025} C ${width * 0.76} ${horizon - height * 0.06}, ${width * 0.88} ${horizon}, ${width} ${horizon - height * 0.03} L ${width} ${height} L 0 ${height} Z`}
          fill={palette.ground}
          opacity={0.92}
        />
        <Path d={road.surface} fill={palette.road} opacity={0.88} />
        <Path
          d={road.line}
          fill="none"
          stroke="#FFE8B5"
          strokeWidth={Math.max(1, width * 0.006)}
          strokeDasharray={`${width * 0.035} ${width * 0.03}`}
          opacity={0.45}
        />
        {/* 필름 그레인처럼 보이는 옅은 점들. 캡처 결과에도 같은 질감이 남는다. */}
        {Array.from({ length: 28 }, (_, i) => (
          <Circle
            key={i}
            cx={((i * 73) % 100) / 100 * width}
            cy={((i * 41) % 100) / 100 * height}
            r={width * (i % 3 === 0 ? 0.003 : 0.002)}
            fill="#FFF7EA"
            opacity={palette.stars}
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

/** 지평선에서 오른쪽으로 휘어 나가는 길. 왼쪽과 아래에 놓이는 제목·지표 뒤를 지나지 않는다. */
function roadPaths(w: number, h: number, horizon: number) {
  const x = (v: number) => (v * w).toFixed(1);
  const y = (v: number) => (horizon + v * (h - horizon)).toFixed(1);
  return {
    surface: `M${x(0.6)} ${y(0)}C${x(0.64)} ${y(0.16)} ${x(0.8)} ${y(0.2)} ${x(1.02)} ${y(0.26)}L${x(1.02)} ${y(0.62)}C${x(0.76)} ${y(0.5)} ${x(0.58)} ${y(0.28)} ${x(0.585)} ${y(0)}Z`,
    line: `M${x(0.593)} ${y(0.02)}C${x(0.61)} ${y(0.22)} ${x(0.78)} ${y(0.34)} ${x(1.02)} ${y(0.43)}`,
  };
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
