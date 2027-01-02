import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { formatDuration } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { TrackPoint } from '@/lib/metrics';
import { downsamplePeaks, toPath } from '@/lib/route';
import { colors, fonts } from '@/theme';

import { Text } from './Text';

const HEIGHT = 140;
const TOP = 8;
/** 오른쪽 눈금 숫자 자리 */
const AXIS_W = 30;

/** 시간에 따른 속도. 손가락을 대고 움직이면 그 시점의 값을 보여준다. */
export function SpeedChart({ points, width }: { points: TrackPoint[]; width: number }) {
  const { t, fmt } = useI18n();
  const [touchX, setTouchX] = useState<number | null>(null);
  const data = useMemo(() => downsamplePeaks(points, 240), [points]);
  if (data.length < 2) return null;

  const t0 = data[0].t;
  const plotW = width - AXIS_W;
  const span = data[data.length - 1].t - t0;
  const peak = data.reduce((m, p) => Math.max(m, p.speed ?? 0), 0);
  // 눈금은 두 칸, 최댓값은 40(km/h 또는 mph)의 배수
  const axisMax = Math.max(40, Math.ceil(fmt.speedValue(peak) / 40) * 40);
  const y = (speed: number) => HEIGHT - (speed / axisMax) * (HEIGHT - TOP);
  const xy = data.map((p) => ({ x: ((p.t - t0) / span) * plotW, y: y(fmt.speedValue(p.speed ?? 0)), p }));
  const active =
    touchX === null
      ? null
      : xy.reduce((a, b) => (Math.abs(b.x - touchX) < Math.abs(a.x - touchX) ? b : a));

  const speedText = (mps: number) => {
    const { value, unit } = fmt.speed(mps);
    return `${value} ${unit}`;
  };

  return (
    <View style={{ direction: 'ltr' }}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('chart.title')}</Text>
        <Text style={active ? styles.readout : styles.axis}>
          {active
            ? `${formatDuration(active.p.t - t0)} · ${speedText(active.p.speed ?? 0)}`
            : t('chart.hint')}
        </Text>
      </View>
      <View
        accessible
        accessibilityLabel={t('chart.a11y', { max: speedText(peak) })}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => setTouchX(e.nativeEvent.locationX)}
        onResponderMove={(e) => setTouchX(e.nativeEvent.locationX)}
        onResponderRelease={() => setTouchX(null)}
        onResponderTerminate={() => setTouchX(null)}>
        <Svg width={width} height={HEIGHT} pointerEvents="none">
          {[0, axisMax / 2, axisMax].map((v) => (
            <Line key={v} x1={0} x2={plotW} y1={y(v)} y2={y(v)} stroke={colors.line} strokeWidth={1} />
          ))}
          <Path
            d={`${toPath(xy)}L${plotW} ${HEIGHT}L0 ${HEIGHT}Z`}
            fill={colors.accent}
            fillOpacity={0.12}
          />
          <Path d={toPath(xy)} stroke={colors.accent} strokeWidth={2} strokeLinejoin="round" fill="none" />
          {active && (
            <>
              <Line x1={active.x} x2={active.x} y1={0} y2={HEIGHT} stroke={colors.muted} strokeWidth={1} />
              <Circle cx={active.x} cy={active.y} r={5} fill={colors.accent} stroke={colors.surfaceSolid} strokeWidth={2} />
            </>
          )}
        </Svg>
        {[axisMax / 2, axisMax].map((v) => (
          <Text key={v} pointerEvents="none" style={[styles.axis, styles.yLabel, { top: y(v) - 8 }]}>
            {v}
          </Text>
        ))}
      </View>
      <View style={styles.footer}>
        <Text style={styles.axis}>0:00</Text>
        <Text style={styles.axis}>{formatDuration(span)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { color: colors.text, fontSize: 16, fontFamily: fonts.bold },
  readout: { color: colors.text, fontSize: 14, fontFamily: fonts.semiBold },
  axis: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12 },
  yLabel: { position: 'absolute', right: 0 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginRight: AXIS_W },
});
