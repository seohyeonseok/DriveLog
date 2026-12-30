import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RouteMap } from '@/components/RouteMap';
import { SpeedChart } from '@/components/SpeedChart';
import { Button, Card, Stat } from '@/components/ui';
import { deleteDrive, getDrive, getPoints } from '@/lib/db';
import { formatDuration } from '@/lib/format';
import { driveTitle, useI18n } from '@/lib/i18n';
import { summarize } from '@/lib/metrics';
import { toRoute } from '@/lib/route';
import { colors, fonts, SPEED_RAMP } from '@/theme';

export default function DriveDetail() {
  const { t, fmt } = useI18n();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const insets = useSafeAreaInsets();
  const inner = useWindowDimensions().width - 66;
  const drive = useMemo(() => getDrive(id), [id]);
  const points = useMemo(() => summarize(getPoints(id)).points, [id]);
  // 지도는 확대할 수 있어 저장된 썸네일용 경로보다 촘촘하게 그린다
  const route = useMemo(() => toRoute(points, 600), [points]);

  if (!drive) return <Text style={styles.missing}>{t('common.notFound')}</Text>;

  const confirmDelete = () =>
    Alert.alert(t('detail.deleteTitle'), t('detail.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('detail.deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          deleteDrive(id);
          router.back();
        },
      },
    ]);

  const title = driveTitle(t, drive);

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
      <Stack.Screen options={{ title }} />
      <View style={styles.storyHeader}>
        <Text style={styles.eyebrow}>{t('detail.storyCaption')}</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.date}>
          {fmt.date(drive.startedAt)} · {fmt.time(drive.startedAt)}–{fmt.time(drive.endedAt)}
        </Text>
      </View>

      <Card style={styles.mapCard}>
        <RouteMap route={route} width={inner} height={320} />
        <View style={styles.legend}>
          <Text style={styles.muted}>{t('detail.slow')}</Text>
          {SPEED_RAMP.map((c) => (
            <View key={c} style={{ width: 20, height: 6, borderRadius: 3, backgroundColor: c }} />
          ))}
          <Text style={styles.muted}>{t('detail.fast')}</Text>
        </View>
      </Card>

      <Card style={{ gap: 18 }}>
        <View style={styles.row}>
          <Stat label={t('metric.distance')} {...fmt.distance(drive.distanceM)} />
          <Stat label={t('metric.drivingTime')} value={formatDuration(drive.movingMs)} />
        </View>
        <View style={styles.row}>
          <Stat label={t('metric.avgSpeed')} {...fmt.speed(drive.avgSpeed)} />
          <Stat label={t('metric.maxSpeed')} {...fmt.speed(drive.maxSpeed)} />
        </View>
        <View style={styles.row}>
          <Stat
            label={t('metric.stoppedTime')}
            value={formatDuration(drive.endedAt - drive.startedAt - drive.movingMs)}
          />
          <Stat label={t('metric.totalTime')} value={formatDuration(drive.endedAt - drive.startedAt)} />
        </View>
      </Card>

      <Card>
        <SpeedChart points={points} width={inner} />
      </Card>

      <Button
        label={t('detail.share')}
        onPress={() => router.push({ pathname: '/share/[id]', params: { id } })}
      />
      <Button label={t('detail.delete')} variant="secondary" onPress={confirmDelete} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  missing: { color: colors.muted, textAlign: 'center', marginTop: 80, fontSize: 16 },
  storyHeader: { paddingHorizontal: 2, paddingTop: 4 },
  eyebrow: {
    color: colors.accentSoft,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    fontFamily: fonts.display,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '700',
    marginTop: 7,
  },
  date: {
    color: colors.muted,
    fontFamily: fonts.display,
    fontStyle: 'italic',
    fontSize: 15,
    marginTop: 5,
  },
  mapCard: { padding: 8, borderRadius: 30, overflow: 'hidden' },
  muted: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
  },
  row: { flexDirection: 'row', gap: 12 },
});
