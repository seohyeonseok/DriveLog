import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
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
import { CheckMark, toggled, useSelectedLabel } from '@/components/DrivePicker';
import { HomeMap } from '@/components/HomeMap';
import { arrow, Button, BUTTON_HEIGHT, Card, Stat } from '@/components/ui';
import { coverHeightFor } from '@/lib/coverImage';
import {
  closeRecapBanner,
  closeRecapGuide,
  getActiveDrive,
  getClosedRecapBanner,
  isRecapGuideClosed,
  listDrives,
  type Drive,
} from '@/lib/db';
import { listDriveCovers, type DriveCoverImage } from '@/lib/driveCover';
import { formatDuration } from '@/lib/format';
import { driveTitle, useI18n } from '@/lib/i18n';
import { bannerKey, needsRecapGuide, periodRange, suggestedPeriod, type RecapPeriod } from '@/lib/recap';
import { colors, fonts } from '@/theme';

function Header({ drives }: { drives: Drive[] }) {
  const { t, fmt } = useI18n();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = drives.filter((d) => d.startedAt >= monthStart);
  const recap = suggestedPeriod(drives, now);
  const [bannerClosed, setBannerClosed] = useState(() => getClosedRecapBanner() === bannerKey(now));
  const [guideClosed, setGuideClosed] = useState(isRecapGuideClosed);
  const closeBanner = () => {
    closeRecapBanner(bannerKey(now));
    setBannerClosed(true);
  };
  const closeGuide = () => {
    closeRecapGuide();
    setGuideClosed(true);
  };
  const showBanner = recap === 'lastMonth' && !bannerClosed;
  const sum = (pick: (d: Drive) => number) => month.reduce((s, d) => s + pick(d), 0);

  return (
    <View style={{ gap: 14 }}>
      {showBanner && <RecapBanner text={t('home.recapBanner')} onOpen={() => openRecap({ period: 'lastMonth' })} onClose={closeBanner} />}
      {/* 두 배너가 겹치면 월초 배너를 먼저 보여 준다 */}
      {!showBanner && !guideClosed && needsRecapGuide(drives.length) && (
        <RecapBanner
          text={t('home.recapGuide')}
          onOpen={() => openRecap(recap ? { period: recap } : { drives: drives.map((d) => d.id).join() })}
          onClose={closeGuide}
        />
      )}
      <View>
        <Text style={styles.eyebrow}>{t('home.feedTitle')}</Text>
        <Text style={styles.greeting}>{t('home.greeting')}</Text>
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
              onPress={() => openRecap({ period: recap })}
              style={styles.recapButton}
            />
          )}
        </Card>
      )}
    </View>
  );
}

const openRecap = (params: { period: RecapPeriod } | { drives: string }) => router.push({ pathname: '/recap', params });

/** 리캡을 알리는 띠. 닫거나 눌러서 보면 다시 나오지 않는다. */
function RecapBanner({ text, onOpen, onClose }: { text: string; onOpen: () => void; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.banner}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          onClose();
          onOpen();
        }}
        style={styles.bannerBody}>
        <Text style={styles.bannerText}>{text}</Text>
        <Text style={styles.bannerText}>{arrow('forward')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('home.recapBannerClose')} onPress={onClose} style={styles.bannerClose}>
        <Text style={styles.bannerCloseText}>✕</Text>
      </Pressable>
    </View>
  );
}

function DriveCard({
  drive,
  width,
  cover,
  checked,
  onPress,
  onLongPress,
}: {
  drive: Drive;
  width: number;
  cover?: DriveCoverImage;
  /** 고르는 중이 아니면 undefined */
  checked?: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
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
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={checked === undefined ? undefined : { checked }}
      accessibilityLabel={`${title}, ${fmt.date(drive.startedAt)}, ${distance.value} ${distance.unit}`}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.driveCard, checked && styles.driveCardChecked, pressed && { opacity: 0.88 }]}>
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
      {checked !== undefined && (
        <View style={styles.cardCheck}>
          <CheckMark checked={checked} />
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
const NONE: ReadonlySet<number> = new Set();

export default function Home() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [drives, setDrives] = useState<Drive[]>([]);
  const [active, setActive] = useState(false);
  const [covers, setCovers] = useState<Record<number, DriveCoverImage>>({});
  /** 리캡에 넣으려고 고른 기록. 고르는 중이 아니면 null */
  const [selected, setSelected] = useState<ReadonlySet<number> | null>(null);
  const selecting = selected !== null;
  const selectedLabel = useSelectedLabel(drives, selected ?? NONE);
  const lastPoint = drives[0]?.route.at(-1);

  useFocusEffect(
    useCallback(() => {
      setDrives(listDrives());
      setCovers(listDriveCovers());
      setActive(getActiveDrive() !== null);
      // 리캡을 만들러 나갔다 오면 선택을 푼다
      return () => setSelected(null);
    }, [])
  );

  // Android 뒤로 가기는 앱을 닫기 전에 선택부터 푼다
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected(null);
      return true;
    });
    return () => sub.remove();
  }, [selecting]);

  const toggle = (id: number) => setSelected((ids) => toggled(ids ?? NONE, id));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          headerRight:
            drives.length > 0
              ? () => (
                  <Pressable accessibilityRole="button" onPress={() => setSelected(selecting ? null : new Set())} hitSlop={8} style={styles.select}>
                    <Text style={styles.selectText}>{t(selecting ? 'common.cancel' : 'home.select')}</Text>
                  </Pressable>
                )
              : undefined,
        }}
      />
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
        extraData={selected}
        renderItem={({ item }) => (
          <DriveCard
            drive={item}
            width={window.width - 34}
            cover={covers[item.id]}
            checked={selected?.has(item.id)}
            onPress={() => (selecting ? toggle(item.id) : router.push({ pathname: '/drive/[id]', params: { id: item.id } }))}
            onLongPress={() => toggle(item.id)}
          />
        )}
        contentContainerStyle={{
          padding: 16,
          gap: 16,
          paddingBottom: insets.bottom + (selecting ? 148 : 104),
        }}
        ListHeaderComponent={<Header drives={drives} />}
      />
      {selected ? (
        <View style={[styles.selection, { paddingBottom: insets.bottom + START_BOTTOM }]}>
          <Text style={styles.selectionText} accessibilityLiveRegion="polite">
            {selectedLabel}
          </Text>
          <Button label={t('home.makeRecap')} onPress={() => openRecap({ drives: [...selected].join() })} disabled={selected.size === 0} />
        </View>
      ) : (
        <Button
          label={t(active ? 'home.resume' : 'home.start')}
          onPress={() => router.push('/record')}
          style={[styles.start, { bottom: insets.bottom + START_BOTTOM }]}
        />
      )}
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
  driveCardChecked: { borderColor: colors.cream },
  cardCheck: { position: 'absolute', top: 14, end: 14 },
  select: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  selectText: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  selection: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  selectionText: { color: colors.text, fontFamily: fonts.bold, fontSize: 16, textAlign: 'center' },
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
