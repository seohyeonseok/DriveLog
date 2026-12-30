import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RouteView } from '@/components/RouteView';
import { Button, Stat } from '@/components/ui';
import { formatDuration } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { startOrResumeDrive, stopDrive, type StartResult } from '@/lib/tracking';
import { useLiveDrive } from '@/lib/useLiveDrive';
import { colors } from '@/theme';

export default function Record() {
  useKeepAwake();
  const { t, fmt } = useI18n();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [status, setStatus] = useState<StartResult | 'error' | 'starting'>('starting');
  const [stopping, setStopping] = useState(false);
  const live = useLiveDrive(status === 'ok');
  const speed = fmt.speed(live?.speed ?? 0);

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
        Alert.alert(t('record.tooShortTitle'), t('record.tooShortBody'));
        router.back();
      } else {
        router.replace({ pathname: '/drive/[id]', params: { id } });
      }
    } catch (e) {
      console.warn(e);
      setStopping(false);
      Alert.alert(t('record.finishFailed'), t('common.retryLater'));
    }
  };

  const confirmFinish = () =>
    Alert.alert(t('record.confirmTitle'), undefined, [
      { text: t('record.confirmKeep'), style: 'cancel' },
      { text: t('record.confirmFinish'), style: 'destructive', onPress: finish },
    ]);

  const frame = { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 };

  if (status !== 'ok' && status !== 'starting') {
    return (
      <View style={[styles.screen, frame, { justifyContent: 'center', gap: 12 }]}>
        <Text style={styles.problem}>{t(`problem.${status}`)}</Text>
        {(status === 'denied' || status === 'imprecise') && (
          <Button label={t('record.openSettings')} onPress={() => Linking.openSettings()} />
        )}
        <Button label={t('record.retry')} variant="secondary" onPress={start} />
        <Button label={t('record.goBack')} variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, frame]}>
      <Text style={styles.status}>{t(live?.hasSignal ? 'record.recording' : 'record.searchingGps')}</Text>
      <View style={{ alignItems: 'center' }}>
        <Text style={styles.speed}>{speed.value}</Text>
        <Text style={styles.unit}>{speed.unit}</Text>
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <RouteView route={live?.route ?? []} width={width - 40} height={220} />
      </View>
      <View style={styles.stats}>
        <Stat label={t('metric.distance')} {...fmt.distance(live?.stats.distanceM ?? 0)} />
        <Stat label={t('metric.elapsedTime')} value={formatDuration(live?.elapsedMs ?? 0)} />
        <Stat label={t('metric.avgSpeed')} {...fmt.speed(live?.stats.avgSpeed ?? 0)} />
      </View>
      <Button label={t('record.finish')} onPress={confirmFinish} disabled={stopping || status === 'starting'} />
      <Button
        label={t('record.backToList')}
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
