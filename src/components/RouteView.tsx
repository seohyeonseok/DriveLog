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
  /** 크림색 종이처럼 밝은 바탕. 출발·도착 표시의 명암을 뒤집는다. */
  onLight?: boolean;
  /** 선 둘레의 어두운 그림자. 투명 스티커에서는 탁해 보여 끈다. */
  outline?: boolean;
};

export function RouteView({ route, width, height, strokeWidth = 4, color, onLight, outline = true }: Props) {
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
  const [mark, base] = onLight ? [colors.ink, colors.cream] : [colors.cream, colors.bgElevated];

  return (
    <Svg width={width} height={height}>
      {/* 밝은 하늘이나 사진 위에서도 묻히지 않게 하는 옅은 그림자 */}
      {outline && !onLight && (
        <Path d={toPath(pts)} stroke={colors.bg} {...line} strokeWidth={strokeWidth * 2.2} opacity={0.4} />
      )}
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
      <Circle cx={start.x} cy={start.y} r={r} fill={base} stroke={mark} strokeWidth={strokeWidth / 2} />
      <Circle cx={end.x} cy={end.y} r={r} fill={mark} stroke={base} strokeWidth={strokeWidth / 2} />
    </Svg>
  );
}
