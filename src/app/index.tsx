import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/Text';
import { DriveCover } from '@/components/DriveCover';
import { HomeMap } from '@/components/HomeMap';
import { arrow, Button, BUTTON_HEIGHT, Card, Stat } from '@/components/ui';
import { coverHeightFor } from '@/lib/coverImage';
import { closeRecapBanner, getActiveDrive, getClosedRecapBanner, listDrives, type Drive } from '@/lib/db';
import { listDriveCovers, type DriveCoverImage } from '@/lib/driveCover';
import { formatDuration } from '@/lib/format';
import { driveTitle, useI18n } from '@/lib/i18n';
import { bannerKey, periodRange, suggestedPeriod, type RecapPeriod } from '@/lib/recap';
import { colors, fonts } from '@/theme';

function Header({ drives }: { drives: Drive[] }) {
  const { t, fmt } = useI18n();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = drives.filter((d) => d.startedAt >= monthStart);
  const recap = suggestedPeriod(drives, now);
  const sum = (pick: (d: Drive) => number) => month.reduce((s, d) => s + pick(d), 0);

  return (
    <View style={{ gap: 14 }}>
      {recap === 'lastMonth' && <RecapBanner month={bannerKey(now)} />}
      <View>
        <Text style={styles.eyebrow}>{t('home.feedTitle')}</Text>
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.greeting}>{t('home.greeting')}</Text>
        <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
      </View>
      {drives.length > 0 && (
        <Card style={styles.totals}>
          <View style={styles.totalsHeader}>
            <Text style={styles.section}>{fmt.month(now.getTime())}</Text>
            <Text style={styles.caption}>{t('home.monthCaption')}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Stat label={t('metric.distance')} {...fmt.distance(sum((d) => d.distanceM))} />
            <Stat label={t('metric.drivingTime')} value={formatDuration(sum((d) => d.movingMs))} />
            <Stat label={t('metric.driveCount')} value={String(month.length)} />
          </View>
          {recap && (
            <Button
              label={t('home.recapButton', { month: fmt.month(periodRange(recap, now).start) })}
              variant="secondary"
              onPress={() => openRecap(recap)}
              style={styles.recapButton}
            />
          )}
        </Card>
      )}
    </View>
  );
}

const openRecap = (period: RecapPeriod) => router.push({ pathname: '/recap', params: { period } });

/** 달이 바뀌면 한 번 알린다. 닫거나 눌러서 보면 그 달에는 다시 나오지 않는다. */
function RecapBanner({ month }: { month: string }) {
  const { t } = useI18n();
  const [closed, setClosed] = useState(() => getClosedRecapBanner() === month);
  if (closed) return null;
  const close = () => {
    closeRecapBanner(month);
    setClosed(true);
  };
  return (
    <View style={styles.banner}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          close();
          openRecap('lastMonth');
        }}
        style={styles.bannerBody}>
        <Text style={styles.bannerText}>{t('home.recapBanner')}</Text>
        <Text style={styles.bannerText}>{arrow('forward')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('home.recapBannerClose')} onPress={close} style={styles.bannerClose}>
        <Text style={styles.bannerCloseText}>✕</Text>
      </Pressable>
    </View>
  );
}

function DriveCard({ drive, width, cover }: { drive: Drive; width: number; cover?: DriveCoverImage }) {
  const { t, fmt } = useI18n();
  const distance = fmt.distance(drive.distanceM);
  const title = driveTitle(t, drive);
  const coverHeight = Math.round(width * 0.62);
  const [failedCoverUri, setFailedCoverUri] = useState<string | null>(null);
  const [titleLines, setTitleLines] = useState(1);
  const image = cover && cover.uri !== failedCoverUri ? cover : null;
  const date = `${fmt.date(drive.startedAt)} · ${fmt.time(drive.startedAt)}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${fmt.date(drive.startedAt)}, ${distance.value} ${distance.unit}`}
      onPress={() => router.push({ pathname: '/drive/[id]', params: { id: drive.id } })}
      style={({ pressed }) => [styles.driveCard, pressed && { opacity: 0.88 }]}>
      {image ? (
        // 공유 카드 자체가 커버다. 제목이 박힌 카드는 아래 메타를 또 붙이지 않는다.
        // 이미지에 제목이 없으면 아래 줄에 날짜·제목·거리·시간을 적는다.
        <Image
          key={image.uri}
          source={{ uri: image.uri }}
          style={{ width, height: coverHeightFor(width, image.aspect), borderRadius: image.titled ? 30 : 0 }}
          resizeMode="cover"
          onError={() => setFailedCoverUri(image.uri)}
        />
      ) : (
        <DriveCover
          startedAt={drive.startedAt}
          width={width}
          height={coverHeight}
          route={drive.route}
          routeStrokeWidth={4}>
          {titleLines > 1 && <TitleShade width={width} height={coverHeight} />}
          <View style={styles.coverText}>
            <Text style={styles.coverDate}>{date}</Text>
            <Text
              numberOfLines={2}
              onTextLayout={(e) => setTitleLines(e.nativeEvent.lines.length)}
              style={styles.coverTitle}>
              {title}
            </Text>
          </View>
        </DriveCover>
      )}
      {(!image || !image.titled) && (
      <View style={styles.driveMeta}>
        <View style={{ flex: 1 }}>
          {image && !image.titled && (
            <View style={{ marginBottom: 8 }}>
              <Text style={styles.metaDate}>{date}</Text>
              <Text numberOfLines={2} style={styles.metaTitle}>
                {title}
              </Text>
            </View>
          )}
          <Text style={styles.metaDistance}>
            {distance.value} <Text style={styles.metaUnit}>{distance.unit}</Text>
          </Text>
          <Text style={styles.muted}>{formatDuration(drive.movingMs)}</Text>
        </View>
        <Text style={styles.arrow}>{arrow('forward')}</Text>
      </View>
      )}
    </Pressable>
  );
}

/** 두 줄 제목은 밝은 하늘까지 올라가므로 글자 뒤를 더 어둡게 덮는다 */
function TitleShade({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="titleShade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.2" stopColor="#000" stopOpacity={0} />
          <Stop offset="0.5" stopColor="#000" stopOpacity={0.55} />
          <Stop offset="1" stopColor="#000" stopOpacity={0.6} />
        </LinearGradient>
      </Defs>
      <Rect width={width} height={height} fill="url(#titleShade)" />
    </Svg>
  );
}

const START_BOTTOM = 20;

export default function Home() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [drives, setDrives] = useState<Drive[]>([]);
  const [active, setActive] = useState(false);
  const [covers, setCovers] = useState<Record<number, DriveCoverImage>>({});
  const lastPoint = drives[0]?.route.at(-1);

  useFocusEffect(
    useCallback(() => {
      setDrives(listDrives());
      setCovers(listDriveCovers());
      setActive(getActiveDrive() !== null);
    }, [])
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.backdrop}>
        <HomeMap
          width={window.width}
          height={Math.round(window.height * 0.68)}
          fallback={lastPoint ? { latitude: lastPoint.lat, longitude: lastPoint.lon } : null}
          bottomInset={insets.bottom + START_BOTTOM + BUTTON_HEIGHT + 8}
        />
      </View>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={drives}
        keyExtractor={(d) => String(d.id)}
        renderItem={({ item }) => <DriveCard drive={item} width={window.width - 34} cover={covers[item.id]} />}
        contentContainerStyle={{
          padding: 16,
          gap: 16,
          paddingBottom: insets.bottom + 104,
        }}
        ListHeaderComponent={<Header drives={drives} />}
      />
      <Button
        label={t(active ? 'home.resume' : 'home.start')}
        onPress={() => router.push('/record')}
        style={[styles.start, { bottom: insets.bottom + START_BOTTOM }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', borderRadius: 18, backgroundColor: colors.accent, overflow: 'hidden' },
  bannerBody: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 14, paddingLeft: 18 },
  bannerText: { flexShrink: 1, color: colors.onAccent, fontFamily: fonts.bold, fontSize: 15 },
  bannerClose: { minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  bannerCloseText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 15 },
  recapButton: { marginTop: 14, minHeight: 46 },
  eyebrow: {
    color: colors.accentSoft,
    fontSize: 12,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  greeting: {
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.8,
    marginTop: 8,
  },
  subtitle: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, marginTop: 8 },
  totals: { backgroundColor: colors.surfaceSolid },
  totalsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  section: { color: colors.text, fontSize: 20, fontFamily: fonts.bold },
  caption: { color: colors.accentSoft, fontSize: 12, fontFamily: fonts.bold, letterSpacing: 0.6 },
  driveCard: {
    borderRadius: 30,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSolid,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 5,
  },
  coverText: { position: 'absolute', left: 18, right: 18, bottom: 16 },
  coverDate: {
    color: 'rgba(255,247,234,0.88)',
    fontSize: 14,
    fontFamily: fonts.semiBold,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 8,
  },
  coverTitle: {
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 35,
    letterSpacing: -0.8,
    marginTop: 3,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 10,
  },
  driveMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  metaDate: { color: colors.muted, fontSize: 14, fontFamily: fonts.semiBold },
  metaTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.8, marginTop: 2 },
  metaDistance: { color: colors.text, fontSize: 22, fontFamily: fonts.extraBold, fontVariant: ['tabular-nums'] },
  metaUnit: { color: colors.muted, fontSize: 14, fontFamily: fonts.bold },
  muted: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, marginTop: 3 },
  arrow: { color: colors.accentSoft, fontSize: 34, lineHeight: 34, fontFamily: fonts.regular },
  backdrop: { position: 'absolute', left: 0, bottom: 0 },
  start: { position: 'absolute', left: 20, right: 20 },
});
