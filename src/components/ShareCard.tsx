import type { ComponentRef, Ref } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type { Drive } from '@/lib/db';
import { formatDuration, type Formatter } from '@/lib/format';
import { driveTitle, useI18n, type TranslationKey } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

import { DriveCover } from './DriveCover';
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

/**
 * bottom: 크림색 필름 프레임과 캡션 영역을 가진 다이어리형
 * route: 경로를 서명처럼 크게 보여주는형
 * minimal: 스토리처럼 지표 하나만 남기는형
 */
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
  const isFilm = layout === 'bottom';
  const captionHeight = isFilm ? u * 34 : 0;
  const imageHeight = height - captionHeight;
  const frameInset = isFilm ? u * 3.2 : 0;
  const imageWidth = width - frameInset * 2;
  const imageTop = isFilm ? frameInset : 0;
  const [hero, ...rest] = metrics;
  const title = driveTitle(t, drive);
  const date = fmt.date(drive.startedAt);

  const shadow = {
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: u * 1.5,
    textShadowOffset: { width: 0, height: 0 },
  };

  const metricText = (key: MetricKey, size: number, dark = false) => {
    const { value, unit }: ReturnType<Metric['value']> = METRICS[key].value(drive, fmt);
    return (
      <Text
        allowFontScaling={false}
        style={[
          styles.bold,
          !dark && shadow,
          { fontSize: u * size, color: dark ? colors.ink : '#FFF7EA' },
        ]}>
        {value}
        {unit ? <Text style={{ fontSize: u * size * 0.45 }}> {unit}</Text> : null}
      </Text>
    );
  };

  const metricRow = (keys: MetricKey[], dark = false) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: u * 4 }}>
      {keys.map((key) => (
        <View key={key}>
          <Text
            allowFontScaling={false}
            style={[
              styles.label,
              !dark && shadow,
              { fontSize: u * 3, color: dark ? 'rgba(43,33,24,0.66)' : 'rgba(255,247,234,0.86)' },
            ]}>
            {t(METRICS[key].label)}
          </Text>
          {metricText(key, 6, dark)}
        </View>
      ))}
    </View>
  );

  const cover = (
    <View
      style={{
        position: 'absolute',
        left: frameInset,
        top: imageTop,
        width: imageWidth,
        height: imageHeight - frameInset,
        overflow: 'hidden',
        borderRadius: isFilm ? u * 1.2 : 0,
        backgroundColor: colors.surfaceSolid,
      }}>
      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          fadeDuration={0}
          onLoad={onPhotoLoad}
        />
      ) : (
        <DriveCover
          startedAt={drive.startedAt}
          width={imageWidth}
          height={imageHeight - frameInset}
          route={layout === 'route' ? drive.route : undefined}
          routeStrokeWidth={u * 1.15}
        />
      )}
      <Svg width={imageWidth} height={imageHeight - frameInset} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="shareShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000" stopOpacity={layout === 'route' ? 0.42 : 0.3} />
            <Stop offset="0.38" stopColor="#000" stopOpacity={layout === 'route' ? 0.18 : 0} />
            <Stop offset="1" stopColor="#000" stopOpacity={isFilm ? 0.28 : 0.72} />
          </LinearGradient>
        </Defs>
        <Rect width={imageWidth} height={imageHeight - frameInset} fill="url(#shareShade)" />
      </Svg>
    </View>
  );

  return (
    // collapsable=false: Android가 이 View를 최적화로 없애면 캡처할 수 없다
    <View
      ref={ref}
      collapsable={false}
      style={{
        width,
        height,
        backgroundColor: isFilm ? colors.cream : colors.surfaceSolid,
        overflow: 'hidden',
      }}>
      {cover}

      {!isFilm && (
        <View style={[StyleSheet.absoluteFill, { padding: pad, justifyContent: 'space-between' }]}>
          <View style={styles.row}>
            <View style={{ flexShrink: 1 }}>
              <Text
                allowFontScaling={false}
                style={[styles.title, shadow, { fontSize: u * 6.2, lineHeight: u * 7.2 }]}>
                {title}
              </Text>
              <Text
                allowFontScaling={false}
                style={[styles.date, shadow, { fontSize: u * 3.4, marginTop: u * 1 }]}>
                {date}
              </Text>
            </View>
            <Text allowFontScaling={false} style={[styles.brand, shadow, { fontSize: u * 3 }]}>
              DriveLog
            </Text>
          </View>

          {layout === 'route' && photoUri && (
            <RouteView
              route={drive.route}
              width={width - pad * 2}
              height={Math.max(u * 28, height - u * 52)}
              strokeWidth={u * 1.35}
              color={colors.accentSoft}
            />
          )}

          <View style={[styles.row, { alignItems: 'flex-end' }]}>
            {layout === 'minimal' ? (
              <View>
                {hero && (
                  <>
                    <Text allowFontScaling={false} style={[styles.label, shadow, { fontSize: u * 3 }]}>
                      {t(METRICS[hero].label)}
                    </Text>
                    {metricText(hero, 15)}
                  </>
                )}
                {rest.length > 0 && <View style={{ marginTop: u * 2 }}>{metricRow(rest)}</View>}
              </View>
            ) : (
              <View style={{ gap: u * 2, flexShrink: 1 }}>
                {hero && (
                  <View>
                    <Text allowFontScaling={false} style={[styles.label, shadow, { fontSize: u * 3 }]}>
                      {t(METRICS[hero].label)}
                    </Text>
                    {metricText(hero, 14)}
                  </View>
                )}
                {rest.length > 0 && metricRow(rest)}
              </View>
            )}
            {layout === 'minimal' && (
              <RouteView
                route={drive.route}
                width={u * 25}
                height={u * 25}
                strokeWidth={u * 0.95}
                color={colors.accentSoft}
              />
            )}
          </View>
        </View>
      )}

      {isFilm && (
        <>
          <View
            style={{
              position: 'absolute',
              left: pad,
              right: pad,
              top: pad,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
            }}>
            <Text allowFontScaling={false} style={[styles.date, shadow, { fontSize: u * 3.4 }]}>
              {date}
            </Text>
            <Text allowFontScaling={false} style={[styles.brand, shadow, { fontSize: u * 3 }]}>
              DriveLog
            </Text>
          </View>
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: captionHeight,
              paddingHorizontal: pad,
              paddingTop: u * 3.4,
              paddingBottom: u * 3,
              flexDirection: 'row',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: u * 4,
            }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.filmTitle, { fontSize: u * 6, lineHeight: u * 7 }]}>
                {title}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: u * 5, marginTop: u * 1.6 }}>
                {hero && metricText(hero, 9.5, true)}
                {rest.length > 0 && metricRow(rest, true)}
              </View>
            </View>
            <RouteView
              route={drive.route}
              width={u * 23}
              height={u * 23}
              strokeWidth={u * 0.95}
              color={colors.accent}
            />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  bold: { color: '#FFF7EA', fontWeight: '800', fontVariant: ['tabular-nums'] },
  label: { color: 'rgba(255,247,234,0.86)', fontWeight: '700' },
  title: { color: '#FFF7EA', fontFamily: fonts.display, fontWeight: '700' },
  filmTitle: { color: colors.ink, fontFamily: fonts.display, fontWeight: '700' },
  date: { color: 'rgba(255,247,234,0.9)', fontFamily: fonts.display, fontStyle: 'italic', fontWeight: '600' },
  brand: { color: 'rgba(255,247,234,0.88)', fontWeight: '800', letterSpacing: 0.6 },
});
