import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { LiveMap } from '@/components/LiveMap';
import { canShowMap } from '@/components/RouteMap';
import { RouteView } from '@/components/RouteView';
import { Button, Stat } from '@/components/ui';
import { formatDuration } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { startOrResumeDrive, stopDrive, type StartResult } from '@/lib/tracking';
import { useLiveDrive } from '@/lib/useLiveDrive';
import { colors } from '@/theme';

/** 상태 표시줄 아래로 상태·속도·단위가 차지하는 높이 */
const HEADER_HEIGHT = 160;
const FADE_HEIGHT = 40;

export default function Record() {
  useKeepAwake();
  const { t, fmt } = useI18n();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [status, setStatus] = useState<StartResult | 'error' | 'starting'>('starting');
  const [mapHeight, setMapHeight] = useState(0);
  const [stopping, setStopping] = useState(false);
  const live = useLiveDrive(status === 'ok');
  const paddingBottom = insets.bottom + 20;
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

  if (status !== 'ok' && status !== 'starting') {
    return (
      <View style={[styles.problemScreen, { paddingTop: insets.top + 16, paddingBottom }]}>
        <Text style={styles.problem}>{t(`problem.${status}`)}</Text>
        {(status === 'denied' || status === 'imprecise') && (
          <Button label={t('record.openSettings')} onPress={() => Linking.openSettings()} />
        )}
        <Button label={t('record.retry')} variant="secondary" onPress={start} />
        <Button label={t('record.goBack')} variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const trail = live?.trail ?? [];
  const headerHeight = insets.top + HEADER_HEIGHT;
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.map} onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
        {canShowMap ? (
          <LiveMap trail={trail} topInset={headerHeight} />
        ) : (
          <View style={{ marginTop: headerHeight, marginHorizontal: 20 }}>
            <RouteView route={trail} width={width - 40} height={Math.max(0, mapHeight - headerHeight - 16)} />
          </View>
        )}
        <View style={[styles.header, { height: headerHeight + FADE_HEIGHT, paddingTop: insets.top + 8 }]} pointerEvents="none">
          <Svg width={width} height={headerHeight + FADE_HEIGHT} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="headerFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.bg} stopOpacity={1} />
                <Stop offset="0.6" stopColor={colors.bg} stopOpacity={0.85} />
                <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width={width} height={headerHeight + FADE_HEIGHT} fill="url(#headerFade)" />
          </Svg>
          <Text style={styles.status}>{t(live?.hasSignal ? 'record.recording' : 'record.searchingGps')}</Text>
          <Text style={styles.speed}>{speed.value}</Text>
          <Text style={styles.unit}>{speed.unit}</Text>
        </View>
      </View>
      <View style={[styles.panel, { paddingBottom }]}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  problemScreen: { flex: 1, paddingHorizontal: 20, justifyContent: 'center', gap: 12 },
  map: { flex: 1, overflow: 'hidden' },
  header: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  panel: { paddingHorizontal: 20, paddingTop: 20, backgroundColor: colors.bg },
  status: { color: colors.muted, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  speed: { color: colors.text, fontSize: 88, lineHeight: 96, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unit: { color: colors.muted, fontSize: 20, fontWeight: '600' },
  stats: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  problem: { color: colors.text, fontSize: 18, lineHeight: 27, textAlign: 'center', marginBottom: 12 },
});
