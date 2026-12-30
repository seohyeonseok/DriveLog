import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RouteView } from '@/components/RouteView';
import { Button, Card, Stat } from '@/components/ui';
import { getActiveDrive, listDrives, type Drive } from '@/lib/db';
import { formatDate, formatDuration, formatKm, formatTime } from '@/lib/format';
import { colors } from '@/theme';

function Totals({ drives }: { drives: Drive[] }) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const month = drives.filter((d) => d.startedAt >= monthStart);
  const sum = (pick: (d: Drive) => number) => month.reduce((s, d) => s + pick(d), 0);
  return (
    <Card>
      <Text style={styles.section}>{now.getMonth() + 1}월</Text>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Stat label="거리" value={formatKm(sum((d) => d.distanceM))} unit="km" />
        <Stat label="주행 시간" value={formatDuration(sum((d) => d.movingMs))} />
        <Stat label="횟수" value={String(month.length)} unit="회" />
      </View>
    </Card>
  );
}

function DriveRow({ drive }: { drive: Drive }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/drive/[id]', params: { id: drive.id } })}>
      <Card style={styles.row}>
        <RouteView route={drive.route} width={64} height={64} strokeWidth={2.5} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{drive.title}</Text>
          <Text style={styles.muted}>
            {formatDate(drive.startedAt)} {formatTime(drive.startedAt)}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.title}>{formatKm(drive.distanceM)} km</Text>
          <Text style={styles.muted}>{formatDuration(drive.movingMs)}</Text>
        </View>
      </Card>
    </Pressable>
  );
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const [drives, setDrives] = useState<Drive[]>([]);
  const [active, setActive] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setDrives(listDrives());
      setActive(getActiveDrive() !== null);
    }, [])
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={drives}
        keyExtractor={(d) => String(d.id)}
        renderItem={({ item }) => <DriveRow drive={item} />}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 100 }}
        ListHeaderComponent={drives.length > 0 ? <Totals drives={drives} /> : undefined}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>아직 기록이 없어요</Text>
            <Text style={[styles.muted, { textAlign: 'center' }]}>
              출발하기 전에 주행 시작을 누르세요.{'\n'}화면을 꺼도 계속 기록합니다.
            </Text>
          </View>
        }
      />
      <Button
        label={active ? '기록 중인 주행 보기' : '주행 시작'}
        onPress={() => router.push('/record')}
        style={[styles.start, { bottom: insets.bottom + 20 }]}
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
  start: { position: 'absolute', left: 20, right: 20 },
});
