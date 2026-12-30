import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RouteView } from '@/components/RouteView';
import { Button, Stat } from '@/components/ui';
import { formatDuration, formatKm, formatKmh } from '@/lib/format';
import { startOrResumeDrive, stopDrive, type StartResult } from '@/lib/tracking';
import { useLiveDrive } from '@/lib/useLiveDrive';
import { colors } from '@/theme';

const PROBLEMS: Record<Exclude<StartResult, 'ok'> | 'error', string> = {
  denied: '주행을 기록하려면 위치 권한이 필요해요. 설정에서 위치를 허용해 주세요.',
  imprecise: '대략적인 위치로는 경로를 그릴 수 없어요. 설정에서 정확한 위치를 켜 주세요.',
  'services-off': '기기의 위치 서비스가 꺼져 있어요. 켠 다음 다시 시도해 주세요.',
  error: '위치 수집을 시작하지 못했어요. 다시 시도해 주세요.',
};

export default function Record() {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [status, setStatus] = useState<StartResult | 'error' | 'starting'>('starting');
  const [stopping, setStopping] = useState(false);
  const live = useLiveDrive(status === 'ok');

  const start = () =>
    startOrResumeDrive().then(setStatus, (e) => {
      console.warn(e);
      setStatus('error');
    });
  useEffect(() => {
    start();
  }, []);

  const finish = async () => {
    setStopping(true);
    try {
      const id = await stopDrive();
      if (id === null) {
        Alert.alert('저장하지 않았어요', '이동 거리가 너무 짧은 주행이에요.');
        router.back();
      } else {
        router.replace({ pathname: '/drive/[id]', params: { id } });
      }
    } catch (e) {
      console.warn(e);
      setStopping(false);
      Alert.alert('종료하지 못했어요', '다시 시도해 주세요.');
    }
  };

  const confirmFinish = () =>
    Alert.alert('주행을 종료할까요?', undefined, [
      { text: '계속 기록', style: 'cancel' },
      { text: '종료', style: 'destructive', onPress: finish },
    ]);

  const frame = { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 };

  if (status !== 'ok' && status !== 'starting') {
    return (
      <View style={[styles.screen, frame, { justifyContent: 'center', gap: 12 }]}>
        <Text style={styles.problem}>{PROBLEMS[status]}</Text>
        {(status === 'denied' || status === 'imprecise') && (
          <Button label="설정 열기" onPress={() => Linking.openSettings()} />
        )}
        <Button label="다시 시도" variant="secondary" onPress={start} />
        <Button label="돌아가기" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, frame]}>
      <Text style={styles.status}>{live?.hasSignal ? '기록 중' : 'GPS 신호를 찾는 중'}</Text>
      <View style={{ alignItems: 'center' }}>
        <Text style={styles.speed}>{formatKmh(live?.speed ?? 0)}</Text>
        <Text style={styles.unit}>km/h</Text>
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <RouteView route={live?.route ?? []} width={width - 40} height={220} />
      </View>
      <View style={styles.stats}>
        <Stat label="거리" value={formatKm(live?.stats.distanceM ?? 0)} unit="km" />
        <Stat label="경과 시간" value={formatDuration(live?.elapsedMs ?? 0)} />
        <Stat label="평균 속도" value={formatKmh(live?.stats.avgSpeed ?? 0)} unit="km/h" />
      </View>
      <Button label="주행 종료" onPress={confirmFinish} disabled={stopping || status === 'starting'} />
      <Button
        label="목록으로 (기록은 계속됩니다)"
        variant="secondary"
        onPress={() => router.back()}
        style={{ marginTop: 10 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  status: { color: colors.muted, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  speed: { color: colors.text, fontSize: 128, lineHeight: 140, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unit: { color: colors.muted, fontSize: 20, fontWeight: '600' },
  stats: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  problem: { color: colors.text, fontSize: 18, lineHeight: 27, textAlign: 'center', marginBottom: 12 },
});
