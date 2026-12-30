import type { ComponentRef, Ref } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type { Drive } from '@/lib/db';
import { formatDuration, type Formatter } from '@/lib/format';
import { driveTitle, useI18n, type TranslationKey } from '@/lib/i18n';
import { colors } from '@/theme';

import { RouteView } from './RouteView';

type Metric = {
  label: TranslationKey;
  value: (d: Drive, fmt: Formatter) => { value: string; unit?: string };
};

export const METRICS = {
  distance: { label: 'metric.distance', value: (d, fmt) => fmt.distance(d.distanceM) },
  time: { label: 'metric.drivingTime', value: (d) => ({ value: formatDuration(d.movingMs) }) },
  avg: { label: 'metric.avgSpeed', value: (d, fmt) => fmt.speed(d.avgSpeed) },
  max: { label: 'metric.maxSpeed', value: (d, fmt) => fmt.speed(d.maxSpeed) },
} satisfies Record<string, Metric>;
export type MetricKey = keyof typeof METRICS;

/** value = 가로/세로 */
export const RATIOS = { '4:5': 4 / 5, '1:1': 1, '9:16': 9 / 16 } as const;
export type RatioKey = keyof typeof RATIOS;

export const LAYOUTS = {
  bottom: 'share.layoutBottom',
  route: 'share.layoutRoute',
  minimal: 'share.layoutMinimal',
} as const satisfies Record<string, TranslationKey>;
export type LayoutKey = keyof typeof LAYOUTS;

type Props = {
  ref?: Ref<ComponentRef<typeof View>>;
  drive: Drive;
  photoUri: string | null;
  metrics: MetricKey[];
  layout: LayoutKey;
  width: number;
  height: number;
  onPhotoLoad: () => void;
};

/** 화면 미리보기이자 그대로 캡처되는 결과물. 모든 크기는 카드 폭에 비례한다. */
export function ShareCard({ ref, drive, photoUri, metrics, layout, width, height, onPhotoLoad }: Props) {
  const { t, fmt } = useI18n();
  const u = width / 100;
  const pad = u * 6;
  const shadow = {
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: u * 1.5,
    textShadowOffset: { width: 0, height: 0 },
  };
  const [hero, ...rest] = metrics;

  const metricText = (key: MetricKey, size: number) => {
    const { value, unit }: ReturnType<Metric['value']> = METRICS[key].value(drive, fmt);
    return (
      <Text allowFontScaling={false} style={[styles.bold, shadow, { fontSize: u * size }]}>
        {value}
        {unit ? <Text style={{ fontSize: u * size * 0.45 }}> {unit}</Text> : null}
      </Text>
    );
  };

  const metricRow = (keys: MetricKey[]) => (
    <View style={{ flexDirection: 'row', gap: u * 5 }}>
      {keys.map((key) => (
        <View key={key}>
          <Text allowFontScaling={false} style={[styles.label, shadow, { fontSize: u * 3 }]}>
            {t(METRICS[key].label)}
          </Text>
          {metricText(key, 6)}
        </View>
      ))}
    </View>
  );

  return (
    // collapsable=false: Android가 이 View를 최적화로 없애면 캡처할 수 없다
    <View ref={ref} collapsable={false} style={{ width, height, backgroundColor: colors.surface, overflow: 'hidden' }}>
      {photoUri && (
        <Image
          source={{ uri: photoUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          fadeDuration={0}
          onLoad={onPhotoLoad}
        />
      )}
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000" stopOpacity={layout === 'route' ? 0.5 : 0.35} />
            <Stop offset="0.35" stopColor="#000" stopOpacity={layout === 'route' ? 0.4 : 0} />
            <Stop offset="1" stopColor="#000" stopOpacity={0.75} />
          </LinearGradient>
        </Defs>
        {photoUri && <Rect width={width} height={height} fill="url(#shade)" />}
      </Svg>

      <View style={[StyleSheet.absoluteFill, { padding: pad, justifyContent: 'space-between' }]}>
        <View style={styles.row}>
          <Text allowFontScaling={false} style={[styles.bold, shadow, { fontSize: u * 4 }]}>
            {driveTitle(t, drive)}
          </Text>
          <Text allowFontScaling={false} style={[styles.label, shadow, { fontSize: u * 3.4 }]}>
            {fmt.date(drive.startedAt)}
          </Text>
        </View>

        {layout === 'route' && (
          <RouteView
            route={drive.route}
            width={width - pad * 2}
            height={height - u * 48}
            strokeWidth={u * 1.4}
            color={colors.accent}
          />
        )}

        <View style={[styles.row, { alignItems: 'flex-end' }]}>
          {layout === 'minimal' ? (
            hero && metricText(hero, 11)
          ) : (
            <View style={{ gap: u * 2, flexShrink: 1 }}>
              {hero && (
                <View>
                  <Text allowFontScaling={false} style={[styles.label, shadow, { fontSize: u * 3 }]}>
                    {t(METRICS[hero].label)}
                  </Text>
                  {metricText(hero, 15)}
                </View>
              )}
              {rest.length > 0 && metricRow(rest)}
            </View>
          )}
          {layout === 'bottom' && (
            <RouteView
              route={drive.route}
              width={u * 24}
              height={u * 24}
              strokeWidth={u * 0.9}
              color={colors.accent}
            />
          )}
        </View>
      </View>
      <Text
        allowFontScaling={false}
        style={[styles.label, { position: 'absolute', right: pad, bottom: u * 2, fontSize: u * 2.4 }]}>
        DriveLog
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bold: { color: '#fff', fontWeight: '800' },
  label: { color: 'rgba(255,255,255,0.85)', fontWeight: '600' },
});
