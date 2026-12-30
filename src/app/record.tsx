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

const FADE_HEIGHT = 40;
/** 지도 저작권 표시가 아래 카드에 가리지 않게 띄우는 간격 */
const SHEET_GAP = 6;

export default function Record() {
  useKeepAwake();
  const { t, fmt } = useI18n();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [status, setStatus] = useState<StartResult | 'error' | 'starting'>('starting');
  const [topHeight, setTopHeight] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [stopping, setStopping] = useState(false);
  const live = useLiveDrive(status === 'ok');
  const paddingBottom = insets.bottom + 8;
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
  const recording = live?.hasSignal;
  const measured = topHeight > 0 && sheetHeight > 0;
  return (
    <View style={styles.screen}>
      {measured &&
        (canShowMap ? (
          <LiveMap trail={trail} topInset={topHeight} bottomInset={sheetHeight + SHEET_GAP} />
        ) : (
          <View style={{ marginTop: topHeight, marginHorizontal: 20 }}>
            <RouteView
              route={trail}
              width={window.width - 40}
              height={Math.max(0, window.height - topHeight - sheetHeight - 32)}
            />
          </View>
        ))}

      <View
        style={[styles.top, { paddingTop: insets.top + 8 }]}
        pointerEvents="none"
        onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}>
        <Svg width={window.width} height={topHeight + FADE_HEIGHT} style={styles.fade}>
          <Defs>
            <LinearGradient id="headerFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.bg} stopOpacity={0.95} />
              <Stop offset="0.6" stopColor={colors.bg} stopOpacity={0.75} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={window.width} height={topHeight + FADE_HEIGHT} fill="url(#headerFade)" />
        </Svg>
        <View style={styles.statusPill}>
          <View style={[styles.statusDot, !recording && { backgroundColor: colors.accentSoft }]} />
          <Text style={styles.statusText}>{t(recording ? 'record.recording' : 'record.searchingGps')}</Text>
        </View>
        <Text style={styles.speed}>{speed.value}</Text>
        <Text style={styles.unit}>{speed.unit}</Text>
        <Text style={styles.screenOff}>{t('record.screenOff')}</Text>
      </View>

      <View
        style={[styles.sheet, { bottom: paddingBottom }]}
        onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height + paddingBottom)}>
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
          style={{ marginTop: 9 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  problemScreen: { flex: 1, paddingHorizontal: 20, justifyContent: 'center', gap: 12 },
  problem: { color: colors.text, fontSize: 18, lineHeight: 27, textAlign: 'center', marginBottom: 12 },
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  fade: { position: 'absolute', top: 0, left: 0 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.line,
  },
  statusDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.rose },
  statusText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  speed: {
    color: colors.text,
    fontSize: 96,
    lineHeight: 104,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -3,
  },
  unit: { color: colors.text, fontSize: 19, fontWeight: '800', opacity: 0.88, marginTop: -6 },
  screenOff: { color: colors.muted, fontSize: 13, fontWeight: '600', marginTop: 6 },
  sheet: {
    position: 'absolute',
    left: 12,
    right: 12,
    padding: 16,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.glass,
  },
  stats: { flexDirection: 'row', gap: 12, marginBottom: 15 },
});
