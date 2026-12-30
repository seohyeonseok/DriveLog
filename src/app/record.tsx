import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useId, useMemo, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { LiveRouteMap } from '@/components/LiveRouteMap';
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
  const [status, setStatus] = useState<StartResult | 'error' | 'starting'>('starting');
  const [stopping, setStopping] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const live = useLiveDrive(status === 'ok');
  const speed = fmt.speed(live?.speed ?? 0);
  const scrimId = `recordScrim${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const recording = live?.hasSignal;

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

  const frame = { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 };
  const route = useMemo(() => live?.route ?? [], [live?.route]);

  if (status !== 'ok' && status !== 'starting') {
    return (
      <View style={[styles.problemScreen, frame]}>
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
    <View style={styles.screen}>
      {/* 가운데 실시간 지도가 주인공이다. 오버레이는 위·아래 가장자리에만 얇게 얹는다. */}
      <LiveRouteMap route={route} startedAt={startedAt} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
        <Defs>
          <LinearGradient id={scrimId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#17121D" stopOpacity={0.78} />
            <Stop offset="0.28" stopColor="#17121D" stopOpacity={0} />
            <Stop offset="0.68" stopColor="#17121D" stopOpacity={0} />
            <Stop offset="1" stopColor="#17121D" stopOpacity={0.62} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${scrimId})`} />
      </Svg>

      <View style={[styles.overlay, frame]} pointerEvents="box-none">
        <View style={styles.top} pointerEvents="none">
          <View style={styles.statusPill}>
            <View style={[styles.statusDot, !recording && styles.statusDotSearching]} />
            <Text style={styles.statusText}>
              {t(recording ? 'record.recording' : 'record.searchingGps')}
            </Text>
          </View>
          <Text
            style={styles.speed}
            accessibilityLabel={`${speed.value} ${speed.unit}`}
            numberOfLines={1}
            adjustsFontSizeToFit>
            {speed.value}
          </Text>
          <Text style={styles.unit}>{speed.unit}</Text>
          <Text style={styles.screenOff}>{t('record.screenOff')}</Text>
        </View>

        <View style={styles.sheet}>
          <View style={styles.stats}>
            <Stat label={t('metric.distance')} {...fmt.distance(live?.stats.distanceM ?? 0)} />
            <Stat label={t('metric.elapsedTime')} value={formatDuration(live?.elapsedMs ?? 0)} />
            <Stat label={t('metric.avgSpeed')} {...fmt.speed(live?.stats.avgSpeed ?? 0)} />
          </View>
          <Button
            label={t('record.finish')}
            onPress={confirmFinish}
            disabled={stopping || status === 'starting'}
          />
          <Button
            label={t('record.backToList')}
            variant="secondary"
            onPress={() => router.back()}
            style={{ marginTop: 9 }}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  overlay: {
    flex: 1,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  top: { alignItems: 'center' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.line,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.rose,
    shadowColor: colors.rose,
    shadowOpacity: 0.8,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  statusDotSearching: { backgroundColor: colors.accentSoft, shadowColor: colors.accentSoft },
  statusText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  speed: {
    color: colors.text,
    fontSize: 104,
    lineHeight: 112,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -3,
    textShadowColor: 'rgba(0,0,0,0.48)',
    textShadowRadius: 18,
    textShadowOffset: { width: 0, height: 6 },
    marginTop: 2,
  },
  unit: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    opacity: 0.88,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: 10,
    marginTop: -8,
  },
  screenOff: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    opacity: 0.78,
    marginTop: 7,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowRadius: 8,
  },
  sheet: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 30,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  stats: { flexDirection: 'row', gap: 12, marginBottom: 15 },
  problemScreen: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.bg,
  },
  problem: { color: colors.text, fontSize: 18, lineHeight: 27, textAlign: 'center', marginBottom: 12 },
});
