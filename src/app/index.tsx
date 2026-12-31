import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DriveCover } from '@/components/DriveCover';
import { HomeMap } from '@/components/HomeMap';
import { Button, BUTTON_HEIGHT, Card, Stat } from '@/components/ui';
import { coverHeightFor } from '@/lib/coverImage';
import { getActiveDrive, listDrives, type Drive } from '@/lib/db';
import { listDriveCovers, type DriveCoverImage } from '@/lib/driveCover';
import { formatDuration } from '@/lib/format';
import { driveTitle, useI18n } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

function Header({ drives }: { drives: Drive[] }) {
  const { t, fmt } = useI18n();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = drives.filter((d) => d.startedAt >= monthStart);
  const sum = (pick: (d: Drive) => number) => month.reduce((s, d) => s + pick(d), 0);

  return (
    <View style={{ gap: 14 }}>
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
        </Card>
      )}
    </View>
  );
}

function DriveCard({ drive, width, cover }: { drive: Drive; width: number; cover?: DriveCoverImage }) {
  const { t, fmt } = useI18n();
  const distance = fmt.distance(drive.distanceM);
  const title = driveTitle(t, drive);
  const coverHeight = Math.round(width * 0.62);
  const [failedCoverUri, setFailedCoverUri] = useState<string | null>(null);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${fmt.date(drive.startedAt)}, ${distance.value} ${distance.unit}`}
      onPress={() => router.push({ pathname: '/drive/[id]', params: { id: drive.id } })}
      style={({ pressed }) => [styles.driveCard, pressed && { opacity: 0.88 }]}>
      {cover && cover.uri !== failedCoverUri ? (
        // 공유 카드가 이미 제목·날짜를 담고 있어 글자를 겹치지 않는다
        <Image
          key={cover.uri}
          source={{ uri: cover.uri }}
          style={{ width, height: coverHeightFor(width, cover.aspect) }}
          resizeMode="cover"
          onError={() => setFailedCoverUri(cover.uri)}
        />
      ) : (
        <DriveCover
          startedAt={drive.startedAt}
          width={width}
          height={coverHeight}
          route={drive.route}
          routeStrokeWidth={4}>
          <View style={styles.coverText}>
            <Text style={styles.coverDate}>
              {fmt.date(drive.startedAt)} · {fmt.time(drive.startedAt)}
            </Text>
            <Text style={styles.coverTitle}>{title}</Text>
          </View>
        </DriveCover>
      )}
      <View style={styles.driveMeta}>
        <View>
          <Text style={styles.metaDistance}>
            {distance.value} <Text style={styles.metaUnit}>{distance.unit}</Text>
          </Text>
          <Text style={styles.muted}>{formatDuration(drive.movingMs)}</Text>
        </View>
        <Text style={styles.arrow}>›</Text>
      </View>
    </Pressable>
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
  eyebrow: {
    color: colors.accentSoft,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2.2,
    textTransform: 'uppercase',
  },
  greeting: {
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: 'normal',
    marginTop: 8,
  },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 8 },
  totals: { backgroundColor: colors.surfaceSolid },
  totalsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 13,
  },
  section: { color: colors.text, fontSize: 20, fontWeight: '700' },
  caption: { color: colors.accentSoft, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 },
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
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 8,
  },
  coverTitle: {
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 35,
    fontWeight: 'normal',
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
  metaDistance: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  metaUnit: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14, marginTop: 3 },
  arrow: { color: colors.accentSoft, fontSize: 34, lineHeight: 34, fontWeight: '300' },
  backdrop: { position: 'absolute', left: 0, bottom: 0 },
  start: { position: 'absolute', left: 20, right: 20 },
});
