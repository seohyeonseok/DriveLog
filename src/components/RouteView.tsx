import Svg, { Circle, Path } from 'react-native-svg';

import { projectRoute, speedSegments, toPath, type RoutePoint } from '@/lib/route';
import { colors, SPEED_RAMP } from '@/theme';

type Props = {
  route: RoutePoint[];
  width: number;
  height: number;
  strokeWidth?: number;
  /** 지정하면 단색, 없으면 속도별 색 */
  color?: string;
};

export function RouteView({ route, width, height, strokeWidth = 4, color }: Props) {
  const pts = projectRoute(route, width, height, strokeWidth * 2);
  if (pts.length < 2) return <Svg width={width} height={height} />;

  const maxSpeed = pts.reduce((m, p) => Math.max(m, p.speed), 0);
  const line = {
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  const start = pts[0];
  const end = pts[pts.length - 1];
  const r = strokeWidth * 1.3;

  return (
    <Svg width={width} height={height}>
      <Path
        d={toPath(pts)}
        stroke={color ?? colors.accent}
        strokeWidth={strokeWidth * 2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        opacity={0.24}
      />
      {color ? (
        <Path d={toPath(pts)} stroke={color} {...line} />
      ) : (
        speedSegments(pts, maxSpeed, SPEED_RAMP.length).map((s, i) => (
          <Path key={i} d={toPath(s.pts)} stroke={SPEED_RAMP[s.step]} {...line} />
        ))
      )}
      {/* 출발은 빈 원, 도착은 채운 원 */}
      <Circle cx={start.x} cy={start.y} r={r} fill={colors.bgElevated} stroke={colors.cream} strokeWidth={strokeWidth / 2} />
      <Circle cx={end.x} cy={end.y} r={r} fill={colors.cream} stroke={colors.bgElevated} strokeWidth={strokeWidth / 2} />
    </Svg>
  );
}
