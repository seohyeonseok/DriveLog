import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RouteMap } from '@/components/RouteMap';
import { SpeedChart } from '@/components/SpeedChart';
import { Button, Card, Stat } from '@/components/ui';
import { deleteDrive, getDrive, getPoints } from '@/lib/db';
import { deleteDriveCover } from '@/lib/driveCover';
import { formatDuration } from '@/lib/format';
import { drivingMetrics } from '@/lib/driveMetrics';
import { driveTitle, useI18n } from '@/lib/i18n';
import { driveInsights } from '@/lib/insights';
import { summarize } from '@/lib/metrics';
import { toRoute } from '@/lib/route';
import { colors, fonts, SPEED_RAMP } from '@/theme';

export default function DriveDetail() {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drive = useMemo(() => getDrive(id), [id]);
  const points = useMemo(() => summarize(getPoints(id)).points, [id]);
  // 지도는 확대할 수 있어 저장된 썸네일용 경로보다 촘촘하게 그린다
  const route = useMemo(() => toRoute(points, 600), [points]);

  const insights = useMemo(() => driveInsights(points, fmt.units), [points, fmt.units]);

  if (!drive) return <Text style={styles.missing}>{t('common.notFound')}</Text>;

  const confirmDelete = () =>
    Alert.alert(t('detail.deleteTitle'), t('detail.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('detail.deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          deleteDrive(id);
          deleteDriveCover(id);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
      <Stack.Screen options={{ title: '' }} />
      <View style={styles.storyHeader}>
        <Text style={styles.eyebrow}>{t('detail.storyCaption')}</Text>
        <Text style={styles.storyTitle}>{driveTitle(t, drive)}</Text>
        <Text style={styles.date}>
          {fmt.date(drive.startedAt)} · {fmt.time(drive.startedAt)}–{fmt.time(drive.endedAt)}
        </Text>
      </View>
      <Card style={styles.mapCard}>
        <RouteMap route={route} width={width - 50} height={320} />
        <View style={styles.legend}>
          <Text style={styles.muted}>{t('detail.slow')}</Text>
          {SPEED_RAMP.map((c) => (
            <View key={c} style={{ width: 18, height: 6, borderRadius: 3, backgroundColor: c }} />
          ))}
          <Text style={styles.muted}>{t('detail.fast')}</Text>
        </View>
      </Card>
      <Card style={{ gap: 16 }}>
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
      <Card style={{ gap: 16 }}>
        <Text style={styles.title}>{t('detail.driving')}</Text>
        <View style={styles.grid}>
          {drivingMetrics(drive, insights, i18n).map(({ key, ...stat }) => (
            <View key={key} style={styles.cell}>
              <Stat {...stat} />
            </View>
          ))}
        </View>
        <Text style={styles.note}>{t('detail.drivingNote')}</Text>
      </Card>
      <Card>
        <SpeedChart points={points} width={width - 68} />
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
  storyHeader: { paddingHorizontal: 2 },
  eyebrow: { color: colors.accentSoft, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  storyTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 34, lineHeight: 42, fontWeight: 'normal', marginTop: 6 },
  date: { color: colors.muted, fontSize: 15, marginTop: 4 },
  mapCard: { padding: 8, borderRadius: 30 },
  muted: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 11 },
  row: { flexDirection: 'row', gap: 12 },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 },
  cell: { width: '50%', paddingRight: 12, flexDirection: 'row' },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
});
