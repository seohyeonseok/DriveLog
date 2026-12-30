import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HomeMap } from '@/components/HomeMap';
import { RouteView } from '@/components/RouteView';
import { Button, BUTTON_HEIGHT, Card, Stat } from '@/components/ui';
import { getActiveDrive, listDrives, type Drive } from '@/lib/db';
import { formatDuration } from '@/lib/format';
import { driveTitle, useI18n } from '@/lib/i18n';
import { colors } from '@/theme';

function Totals({ drives }: { drives: Drive[] }) {
  const { t, fmt } = useI18n();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = drives.filter((d) => d.startedAt >= monthStart);
  const sum = (pick: (d: Drive) => number) => month.reduce((s, d) => s + pick(d), 0);
  return (
    <Card>
      <Text style={styles.section}>{fmt.month(now.getTime())}</Text>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Stat label={t('metric.distance')} {...fmt.distance(sum((d) => d.distanceM))} />
        <Stat label={t('metric.drivingTime')} value={formatDuration(sum((d) => d.movingMs))} />
        <Stat label={t('metric.driveCount')} value={String(month.length)} />
      </View>
    </Card>
  );
}

function DriveRow({ drive }: { drive: Drive }) {
  const { t, fmt } = useI18n();
  const distance = fmt.distance(drive.distanceM);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/drive/[id]', params: { id: drive.id } })}>
      <Card style={styles.row}>
        <RouteView route={drive.route} width={64} height={64} strokeWidth={2.5} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{driveTitle(t, drive)}</Text>
          <Text style={styles.muted}>
            {fmt.date(drive.startedAt)}
            {'\n'}
            {fmt.time(drive.startedAt)}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.title}>
            {distance.value} {distance.unit}
          </Text>
          <Text style={styles.muted}>{formatDuration(drive.movingMs)}</Text>
        </View>
      </Card>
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
  const lastPoint = drives[0]?.route.at(-1);

  useFocusEffect(
    useCallback(() => {
      setDrives(listDrives());
      setActive(getActiveDrive() !== null);
    }, [])
  );

  return (
    <View style={{ flex: 1 }}>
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
        renderItem={({ item }) => <DriveRow drive={item} />}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 100 }}
        ListHeaderComponent={drives.length > 0 ? <Totals drives={drives} /> : undefined}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t('home.emptyTitle')}</Text>
            <Text style={[styles.muted, { textAlign: 'center' }]}>{t('home.emptyBody')}</Text>
          </View>
        }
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
  section: { color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14, marginTop: 3, lineHeight: 20 },
  empty: { alignItems: 'center', paddingTop: 140 },
  emptyTitle: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 6 },
  backdrop: { position: 'absolute', left: 0, bottom: 0 },
  start: { position: 'absolute', left: 20, right: 20 },
});
