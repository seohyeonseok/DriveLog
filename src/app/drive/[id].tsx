import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RouteView } from '@/components/RouteView';
import { SpeedChart } from '@/components/SpeedChart';
import { Button, Card, Stat } from '@/components/ui';
import { deleteDrive, getDrive, getPoints } from '@/lib/db';
import { formatDate, formatDuration, formatKm, formatKmh, formatTime } from '@/lib/format';
import { summarize } from '@/lib/metrics';
import { colors, SPEED_RAMP } from '@/theme';

export default function DriveDetail() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const insets = useSafeAreaInsets();
  const inner = useWindowDimensions().width - 64;
  const drive = useMemo(() => getDrive(id), [id]);
  const points = useMemo(() => summarize(getPoints(id)).points, [id]);

  if (!drive) return <Text style={styles.missing}>기록을 찾을 수 없어요.</Text>;

  const confirmDelete = () =>
    Alert.alert('이 기록을 삭제할까요?', '삭제하면 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          deleteDrive(id);
          router.back();
        },
      },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
      <Stack.Screen options={{ title: drive.title }} />
      <Text style={styles.muted}>
        {formatDate(drive.startedAt)} {formatTime(drive.startedAt)}–{formatTime(drive.endedAt)}
      </Text>
      <Card>
        <RouteView route={drive.route} width={inner} height={260} strokeWidth={5} />
        <View style={styles.legend}>
          <Text style={styles.muted}>느림</Text>
          {SPEED_RAMP.map((c) => (
            <View key={c} style={{ width: 18, height: 6, borderRadius: 3, backgroundColor: c }} />
          ))}
          <Text style={styles.muted}>빠름</Text>
        </View>
      </Card>
      <Card style={{ gap: 16 }}>
        <View style={styles.row}>
          <Stat label="거리" value={formatKm(drive.distanceM)} unit="km" />
          <Stat label="주행 시간" value={formatDuration(drive.movingMs)} />
        </View>
        <View style={styles.row}>
          <Stat label="평균 속도" value={formatKmh(drive.avgSpeed)} unit="km/h" />
          <Stat label="최고 속도" value={formatKmh(drive.maxSpeed)} unit="km/h" />
        </View>
        <View style={styles.row}>
          <Stat
            label="정차 시간"
            value={formatDuration(drive.endedAt - drive.startedAt - drive.movingMs)}
          />
          <Stat label="전체 시간" value={formatDuration(drive.endedAt - drive.startedAt)} />
        </View>
      </Card>
      <Card>
        <SpeedChart points={points} width={inner} />
      </Card>
      <Button
        label="공유 카드 만들기"
        onPress={() => router.push({ pathname: '/share/[id]', params: { id } })}
      />
      <Button label="기록 삭제" variant="secondary" onPress={confirmDelete} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  missing: { color: colors.muted, textAlign: 'center', marginTop: 80, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 14 },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 12 },
  row: { flexDirection: 'row', gap: 12 },
});
