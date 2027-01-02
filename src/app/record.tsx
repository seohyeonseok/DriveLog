import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/Text';
import { LiveMap } from '@/components/LiveMap';
import { canShowMap } from '@/components/RouteMap';
import { RouteView } from '@/components/RouteView';
import { arrow, Button, Chip, Stat } from '@/components/ui';
import { getRecordSettings, saveRecordSettings } from '@/lib/db';
import { formatDuration } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import {
  RECORD_METRICS,
  ROUTE_COLORS,
  toggleRecordMetric,
  type RecordMetricKey,
  type RecordSettings,
  type RouteColorKey,
} from '@/lib/recordSettings';
import { startOrResumeDrive, stopDrive, type StartResult } from '@/lib/tracking';
import { useLiveDrive } from '@/lib/useLiveDrive';
import { colors, fonts } from '@/theme';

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
  const [settings, setSettings] = useState<RecordSettings>(getRecordSettings);
  const [editing, setEditing] = useState(false);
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

  const updateSettings = (next: RecordSettings) => {
    setSettings(next);
    saveRecordSettings(next);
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
          <LiveMap
            trail={trail}
            topInset={topHeight}
            bottomInset={sheetHeight + SHEET_GAP}
            routeColor={ROUTE_COLORS[settings.routeColor].line}
            routeGlow={ROUTE_COLORS[settings.routeColor].glow}
          />
        ) : (
          <View style={{ marginTop: topHeight, marginHorizontal: 20 }}>
            <RouteView
              route={trail}
              width={window.width - 40}
              height={Math.max(0, window.height - topHeight - sheetHeight - 32)}
              color={ROUTE_COLORS[settings.routeColor].line}
            />
          </View>
        ))}

      <View
        style={[styles.top, { paddingTop: insets.top + 8 }]}
        pointerEvents="box-none"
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
        <View style={styles.navRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('record.backHint')}
            onPress={() => router.back()}
            hitSlop={8}
            style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}>
            <Text style={styles.navChevron}>{arrow('back')}</Text>
            <Text style={styles.navLabel}>{t('record.back')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('record.customizeTitle')}
            onPress={() => setEditing(true)}
            hitSlop={8}
            style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}>
            <Text style={styles.navLabel}>{t('record.customize')}</Text>
          </Pressable>
        </View>
        <View style={styles.statusPill} pointerEvents="none">
          <View style={[styles.statusDot, !recording && { backgroundColor: colors.accentSoft }]} />
          <Text style={styles.statusText}>{t(recording ? 'record.recording' : 'record.searchingGps')}</Text>
        </View>
        <Text style={styles.speed} pointerEvents="none">{speed.value}</Text>
        <Text style={styles.unit} pointerEvents="none">{speed.unit}</Text>
        <Text style={styles.screenOff} pointerEvents="none">{t('record.screenOff')}</Text>
      </View>

      <View
        style={[styles.sheet, { bottom: paddingBottom }]}
        onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height + paddingBottom)}>
        <View style={styles.stats}>
          {settings.metrics.map((key) => (
            <Stat key={key} {...metricProps(key)} />
          ))}
        </View>
        <Button label={t('record.finish')} onPress={confirmFinish} disabled={stopping || status === 'starting'} />
      </View>

      <Modal visible={editing} transparent animationType="slide" onRequestClose={() => setEditing(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setEditing(false)} />
        <View style={[styles.editor, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.editorHeader}>
            <Text style={styles.editorTitle}>{t('record.customizeTitle')}</Text>
            <Pressable accessibilityRole="button" onPress={() => setEditing(false)} hitSlop={8}>
              <Text style={styles.done}>{t('record.done')}</Text>
            </Pressable>
          </View>
          <Text style={styles.section}>{t('record.customizeMetrics')}</Text>
          <View style={styles.chips}>
            {RECORD_METRICS.map((key) => {
              const order = settings.metrics.indexOf(key);
              return (
                <Chip
                  key={key}
                  label={`${order >= 0 ? `${order + 1} · ` : ''}${metricLabel(key)}`}
                  selected={order >= 0}
                  onPress={() =>
                    updateSettings({ ...settings, metrics: toggleRecordMetric(settings.metrics, key) })
                  }
                />
              );
            })}
          </View>
          <Text style={styles.hint}>{t('record.customizeMetricsHint')}</Text>
          <Text style={styles.section}>{t('record.customizeRouteColor')}</Text>
          <View style={styles.swatches}>
            {(Object.keys(ROUTE_COLORS) as RouteColorKey[]).map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={t(`record.color${key[0].toUpperCase()}${key.slice(1)}` as never)}
                accessibilityState={{ selected: settings.routeColor === key }}
                onPress={() => updateSettings({ ...settings, routeColor: key })}
                style={[
                  styles.swatch,
                  { backgroundColor: ROUTE_COLORS[key].line },
                  settings.routeColor === key && styles.swatchSelected,
                ]}
              />
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );

  function metricLabel(key: RecordMetricKey) {
    return t(
      {
        distance: 'metric.distance',
        elapsed: 'metric.elapsedTime',
        driving: 'metric.drivingTime',
        avg: 'metric.avgSpeed',
        stopped: 'metric.stoppedTime',
      }[key] as never
    );
  }

  function metricProps(key: RecordMetricKey) {
    const elapsed = live?.elapsedMs ?? 0;
    const moving = live?.stats.movingMs ?? 0;
    switch (key) {
      case 'distance':
        return { label: metricLabel(key), ...fmt.distance(live?.stats.distanceM ?? 0) };
      case 'elapsed':
        return { label: metricLabel(key), value: formatDuration(elapsed) };
      case 'driving':
        return { label: metricLabel(key), value: formatDuration(moving) };
      case 'avg':
        return { label: metricLabel(key), ...fmt.speed(live?.stats.avgSpeed ?? 0) };
      case 'stopped':
        return { label: metricLabel(key), value: formatDuration(Math.max(0, elapsed - moving)) };
    }
  }
}

const styles = StyleSheet.create({
  problemScreen: { flex: 1, paddingHorizontal: 20, justifyContent: 'center', gap: 12 },
  problem: { color: colors.text, fontFamily: fonts.regular, fontSize: 18, lineHeight: 27, textAlign: 'center', marginBottom: 12 },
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
  statusText: { color: colors.text, fontSize: 14, fontFamily: fonts.bold },
  speed: {
    color: colors.text,
    fontSize: 96,
    lineHeight: 104,
    fontFamily: fonts.extraBold,
    fontVariant: ['tabular-nums'],
    letterSpacing: -3,
  },
  unit: { color: colors.text, fontSize: 19, fontFamily: fonts.extraBold, opacity: 0.88, marginTop: -6 },
  screenOff: { color: colors.muted, fontSize: 13, fontFamily: fonts.semiBold, marginTop: 6 },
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
  navRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  navButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.line,
  },
  navChevron: { color: colors.text, fontSize: 28, lineHeight: 30, fontFamily: fonts.semiBold, marginTop: -2 },
  navLabel: { color: colors.text, fontSize: 16, fontFamily: fonts.bold },
  pressed: { opacity: 0.62 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  editor: {
    backgroundColor: colors.bgElevated,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  editorHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  editorTitle: { color: colors.text, fontSize: 19, fontFamily: fonts.bold, letterSpacing: -0.4 },
  done: { color: colors.accentSoft, fontSize: 16, fontFamily: fonts.bold, padding: 6 },
  section: { color: colors.text, fontSize: 15, fontFamily: fonts.bold, marginTop: 20, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, marginTop: 10 },
  swatches: { flexDirection: 'row', gap: 14, paddingVertical: 4 },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'transparent' },
  swatchSelected: { borderColor: colors.text, transform: [{ scale: 1.08 }] },
});
