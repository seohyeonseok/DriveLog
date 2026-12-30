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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import {
  DEFAULT_SHARE_OPTIONS,
  LAYOUTS,
  RATIOS,
  ShareCard,
  shareBackdropOffset,
  shareBackdropSize,
  type CardAlign,
  type CardPosition,
  type LayoutKey,
  type RatioKey,
  type ShadeLevel,
  type ShareCardOptions,
  type SharePhoto,
} from '@/components/ShareCard';
import { Button, Chip } from '@/components/ui';
import { getDrive, getPoints } from '@/lib/db';
import { allMetrics, type MetricKey } from '@/lib/driveMetrics';
import { useI18n } from '@/lib/i18n';
import { driveInsights } from '@/lib/insights';
import {
  clampPhotoTransform,
  DEFAULT_PHOTO_TRANSFORM,
  isDefaultPhotoTransform,
  panPhoto,
  pinchPhoto,
  type PhotoTransform,
} from '@/lib/photoFrame';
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

  const [photo, setPhoto] = useState<SharePhoto | null>(null);
  const [photoReady, setPhotoReady] = useState(true);
  const [photoTransform, setPhotoTransform] = useState<PhotoTransform>(DEFAULT_PHOTO_TRANSFORM);
  const [options, setOptions] = useState<ShareCardOptions>(DEFAULT_SHARE_OPTIONS);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [ratio, setRatio] = useState<RatioKey>('4:5');
  const [layout, setLayout] = useState<LayoutKey>('bottom');
  // 지금까지 적용된 변환과, 마지막으로 반영한 이동 거리·배율
  const gestureRef = useRef<{ transform: PhotoTransform; x: number; y: number; scale: number; active: number } | null>(
    null
  );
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
  const frame = shareBackdropSize(layout, width, height, options.position);
  // 비율·레이아웃이 바뀌면 새 프레임 기준으로 다시 가둔다
  const shownTransform = photo ? clampPhotoTransform(photoTransform, frame, photo) : photoTransform;

  // 움직인 만큼만 차례로 더해야 한 손가락 이동과 두 손가락 확대·이동이 서로 어긋나지 않는다
  const panBy = (x: number, y: number) => {
    const g = gestureRef.current;
    if (!g || !photo) return;
    g.transform = panPhoto(g.transform, x - g.x, y - g.y, frame, photo);
    Object.assign(g, { x, y });
    setPhotoTransform(g.transform);
  };

  const pinchBy = (scale: number, focalX: number, focalY: number) => {
    const g = gestureRef.current;
    if (!g || !photo) return;
    // 사진 영역은 카드 안에서 여백만큼 안쪽에 있다 (필름 다이어리)
    const offset = shareBackdropOffset(layout, width, options.position);
    const focal = { x: focalX - offset.x - frame.width / 2, y: focalY - offset.y - frame.height / 2 };
    g.transform = pinchPhoto(g.transform, scale / g.scale, focal, frame, photo);
    g.scale = scale;
    setPhotoTransform(g.transform);
  };

  const beginGesture = (reset: { x: number; y: number } | { scale: number }) => {
    setScrollEnabled(false);
    gestureRef.current ??= { transform: shownTransform, x: 0, y: 0, scale: 1, active: 0 };
    Object.assign(gestureRef.current, reset);
    gestureRef.current.active += 1;
  };

  const endGesture = () => {
    const g = gestureRef.current;
    if (!g) return;
    g.active -= 1;
    if (g.active <= 0) {
      gestureRef.current = null;
      setScrollEnabled(true);
    }
  };

  // 제스처 콜백은 렌더링이 아니라 터치 이벤트에서 실행된다
  /* eslint-disable react-hooks/refs */
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(!!photo)
    .minDistance(2)
    .onBegin(() => beginGesture({ x: 0, y: 0 }))
    .onUpdate((e) => panBy(e.translationX, e.translationY))
    .onFinalize(() => endGesture());

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .enabled(!!photo)
    .onBegin(() => beginGesture({ scale: 1 }))
    .onUpdate((e) => pinchBy(e.scale, e.focalX, e.focalY))
    .onFinalize(() => endGesture());

  const doubleTap = Gesture.Tap()
    .runOnJS(true)
    .enabled(!!photo)
    .numberOfTaps(2)
    .maxDistance(24)
    .onEnd(() => setPhotoTransform(DEFAULT_PHOTO_TRANSFORM));

  const photoGesture = Gesture.Simultaneous(pan, pinch, doubleTap);
  /* eslint-enable react-hooks/refs */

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
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.uri === photo?.uri) return;
    setPhotoReady(false);
    setPhoto({ uri: asset.uri, width: asset.width, height: asset.height });
    setPhotoTransform(DEFAULT_PHOTO_TRANSFORM);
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
      scrollEnabled={scrollEnabled}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}>
      <View style={{ alignItems: 'center' }}>
        <GestureDetector gesture={photoGesture}>
          <View style={{ width, height }}>
            <ShareCard
              ref={cardRef}
              drive={drive}
              photo={photo}
              photoTransform={shownTransform}
              options={options}
              metrics={metrics}
              layout={layout}
              width={width}
              height={height}
              onPhotoLoad={() => setPhotoReady(true)}
            />
          </View>
        </GestureDetector>
      </View>

      {photo ? (
        <>
          <Text style={[styles.hint, { textAlign: 'center' }]}>{t('share.photoHint')}</Text>
          {!isDefaultPhotoTransform(shownTransform) && (
            <View style={[styles.row, { justifyContent: 'center', marginTop: 8 }]}>
              <Chip
                label={t('share.resetPhoto')}
                selected={false}
                onPress={() => setPhotoTransform(DEFAULT_PHOTO_TRANSFORM)}
              />
            </View>
          )}
        </>
      ) : (
        <Text style={[styles.hint, { textAlign: 'center' }]}>{t('share.coverHint')}</Text>
      )}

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

      <Text style={styles.section}>{t('share.customize')}</Text>

      <Text style={styles.subSection}>{t('share.position')}</Text>
      <View style={styles.row}>
        {(
          [
            ['default', t('share.optionDefault')],
            ['top', t('share.positionTop')],
            ['center', t('share.positionCenter')],
            ['bottom', t('share.positionBottom')],
          ] as [CardPosition, string][]
        ).map(([key, label]) => (
          <Chip
            key={key}
            label={label}
            selected={options.position === key}
            onPress={() => setOptions((o) => ({ ...o, position: key }))}
          />
        ))}
      </View>

      <Text style={styles.subSection}>{t('share.align')}</Text>
      <View style={styles.row}>
        {(
          [
            ['default', t('share.optionDefault')],
            ['left', t('share.alignLeft')],
            ['center', t('share.alignCenter')],
            ['right', t('share.alignRight')],
          ] as [CardAlign, string][]
        ).map(([key, label]) => (
          <Chip
            key={key}
            label={label}
            selected={options.align === key}
            onPress={() => setOptions((o) => ({ ...o, align: key }))}
          />
        ))}
      </View>

      <Text style={styles.subSection}>{t('share.shade')}</Text>
      <View style={styles.row}>
        {(
          [
            ['light', t('share.shadeLight')],
            ['default', t('share.optionDefault')],
            ['strong', t('share.shadeStrong')],
          ] as [ShadeLevel, string][]
        ).map(([key, label]) => (
          <Chip
            key={key}
            label={label}
            selected={options.shade === key}
            onPress={() => setOptions((o) => ({ ...o, shade: key }))}
          />
        ))}
      </View>

      <View style={[styles.row, { marginTop: 14 }]}>
        <Chip
          label={t('share.showTitle')}
          selected={options.showTitle}
          onPress={() => setOptions((o) => ({ ...o, showTitle: !o.showTitle }))}
        />
        <Chip
          label={t('share.showBrand')}
          selected={options.showBrand}
          onPress={() => setOptions((o) => ({ ...o, showBrand: !o.showBrand }))}
        />
      </View>

      <View style={[styles.row, { marginTop: 28 }]}>
        <Button label={t('share.save')} variant="secondary" onPress={save} disabled={busy || !photoReady} style={styles.half} />
        <Button label={t('share.share')} onPress={share} disabled={busy || !photoReady} style={styles.half} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 20, marginBottom: 10 },
  subSection: { color: colors.muted, fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 10 },
  half: { flex: 1 },
});
