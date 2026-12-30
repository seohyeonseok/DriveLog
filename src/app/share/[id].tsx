import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  PixelRatio,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import {
  LAYOUTS,
  RATIOS,
  ShareCard,
  type LayoutKey,
  type RatioKey,
} from '@/components/ShareCard';
import { Button, Chip } from '@/components/ui';
import { getDrive, getPoints } from '@/lib/db';
import { allMetrics, type MetricKey } from '@/lib/driveMetrics';
import { useI18n } from '@/lib/i18n';
import { driveInsights } from '@/lib/insights';
import { summarize } from '@/lib/metrics';
import { colors } from '@/theme';

const OUTPUT_WIDTH = 1080;
const PHOTO_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };

const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];

export default function Share() {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const drive = useMemo(() => getDrive(id), [id]);
  const points = useMemo(() => summarize(getPoints(id)).points, [id]);
  const insights = useMemo(() => driveInsights(points, fmt.units), [points, fmt.units]);

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoReady, setPhotoReady] = useState(true);
  const [ratio, setRatio] = useState<RatioKey>('4:5');
  const [layout, setLayout] = useState<LayoutKey>('bottom');
  // 최고 속도는 공개 게시물에 남기기 민감할 수 있어 기본값에서 뺐다
  const [selected, setSelected] = useState<MetricKey[]>(['distance', 'time', 'avg']);
  const [busy, setBusy] = useState(false);

  if (!drive) return <Text style={styles.section}>{t('common.notFound')}</Text>;

  // 9:16에서도 카드 전체가 한 화면에 보이도록 높이를 제한한다
  const width = Math.min(window.width - 32, window.height * 0.58 * RATIOS[ratio]);
  const height = width / RATIOS[ratio];
  const available = allMetrics(drive, insights, i18n);
  const { max } = LAYOUTS[layout];
  // 고른 순서를 지켜 첫 지표가 크게 나오게 한다
  const metrics = selected.flatMap((k) => available.find((m) => m.key === k) ?? []).slice(0, max);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      console.warn(e);
      Alert.alert(t('share.failed'), t('common.retryLater'));
    } finally {
      setBusy(false);
    }
  };

  const applyPhoto = (result: ImagePicker.ImagePickerResult) => {
    if (result.canceled || result.assets[0].uri === photoUri) return;
    setPhotoReady(false);
    setPhotoUri(result.assets[0].uri);
  };

  const takePhoto = () =>
    run(async () => {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t('share.cameraTitle'), t('share.cameraBody'));
        return;
      }
      applyPhoto(await ImagePicker.launchCameraAsync(PHOTO_OPTIONS));
    });

  const pickPhoto = () =>
    run(async () => applyPhoto(await ImagePicker.launchImageLibraryAsync(PHOTO_OPTIONS)));

  const capture = () => {
    // 출력 크기를 iOS는 포인트로, Android는 픽셀로 받는다
    const scale = Platform.OS === 'ios' ? PixelRatio.get() : 1;
    return captureRef(cardRef, {
      format: 'jpg',
      quality: 0.95,
      width: OUTPUT_WIDTH / scale,
      height: Math.round(OUTPUT_WIDTH / RATIOS[ratio]) / scale,
    });
  };

  const share = () =>
    run(async () => {
      const uri = await capture();
      await Sharing.shareAsync(uri.startsWith('file://') ? uri : `file://${uri}`, {
        mimeType: 'image/jpeg',
        UTI: 'public.jpeg',
      });
    });

  const save = () =>
    run(async () => {
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        Alert.alert(t('share.photosTitle'), t('share.photosBody'));
        return;
      }
      const uri = await capture();
      await MediaLibrary.Asset.create(uri.startsWith('file://') ? uri : `file://${uri}`);
      Alert.alert(t('share.saved'));
    });

  const toggle = (key: MetricKey) =>
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}>
      <View style={{ alignItems: 'center' }}>
        <ShareCard
          ref={cardRef}
          drive={drive}
          photoUri={photoUri}
          metrics={metrics}
          layout={layout}
          width={width}
          height={height}
          onPhotoLoad={() => setPhotoReady(true)}
        />
      </View>

      {!photoUri && <Text style={[styles.hint, { textAlign: 'center' }]}>{t('share.coverHint')}</Text>}

      <View style={[styles.row, { marginTop: 16 }]}>
        <Button label={t('share.takePhoto')} variant="secondary" onPress={takePhoto} disabled={busy} style={styles.half} />
        <Button label={t('share.pickPhoto')} variant="secondary" onPress={pickPhoto} disabled={busy} style={styles.half} />
      </View>

      <Text style={styles.section}>{t('share.ratio')}</Text>
      <View style={styles.row}>
        {keysOf(RATIOS).map((k) => (
          <Chip key={k} label={k} selected={ratio === k} onPress={() => setRatio(k)} />
        ))}
      </View>

      <Text style={styles.section}>{t('share.layout')}</Text>
      <View style={styles.row}>
        {keysOf(LAYOUTS).map((k) => (
          <Chip key={k} label={t(LAYOUTS[k].label)} selected={layout === k} onPress={() => setLayout(k)} />
        ))}
      </View>

      <Text style={styles.section}>{t('share.metrics')}</Text>
      <View style={styles.row}>
        {available.map(({ key, label }) => (
          <Chip key={key} label={label} selected={selected.includes(key)} onPress={() => toggle(key)} />
        ))}
      </View>

      <Text style={styles.hint}>{t('share.metricsHint', { max })}</Text>

      <View style={[styles.row, { marginTop: 28 }]}>
        <Button label={t('share.save')} variant="secondary" onPress={save} disabled={busy || !photoReady} style={styles.half} />
        <Button label={t('share.share')} onPress={share} disabled={busy || !photoReady} style={styles.half} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 20, marginBottom: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 10 },
  half: { flex: 1 },
});
