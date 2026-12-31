import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Constants from 'expo-constants';
import * as Sharing from 'expo-sharing';
import RNShare, { Social } from 'react-native-share';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  Linking,
  PixelRatio,
  Platform,
  Pressable,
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
  editorialColor,
  LAYOUTS,
  RATIOS,
  ShareCard,
  shareBackdropOffset,
  shareBackdropSize,
  type CardBackground,
  type LayoutKey,
  type RatioKey,
  type ShareCardOptions,
  type SharePhoto,
} from '@/components/ShareCard';
import { LayoutThumb } from '@/components/LayoutThumb';
import { Button, Chip } from '@/components/ui';
import { getDrive, getPoints, getShareTemplate, saveShareTemplate, type Drive } from '@/lib/db';
import { deleteDriveCover, getDriveCover, saveDriveCover } from '@/lib/driveCover';
import { allMetrics, type MetricKey } from '@/lib/driveMetrics';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { driveInsights } from '@/lib/insights';
import {
  clampPhotoTransform,
  DEFAULT_PHOTO_TRANSFORM,
  isDefaultPhotoTransform,
  panPhoto,
  pinchPhoto,
  type PhotoTransform,
} from '@/lib/photoFrame';
import {
  anchorX,
  centerX,
  ELEMENT_COLORS,
  ELEMENT_FONTS,
  estimateSize,
  metricElementId,
  placeNewMetrics,
  ROUTE_STYLES,
  seedFreeTemplate,
  snapPosition,
  updateElement,
  withMapScale,
  type ElementAlign,
  type ElementColorKey,
  type ElementFontKey,
  type ElementSize,
  type FreeTemplate,
  type RouteStyle,
} from '@/lib/freeCard';
import { summarize } from '@/lib/metrics';
import {
  availableAligns,
  availablePositions,
  type CardAlign,
  type CardPosition,
  type ShadeLevel,
} from '@/lib/shareOptions';
import { colors, fonts } from '@/theme';

const OUTPUT_WIDTH = 1080;
/** 카드는 저장할 크기 그대로 그리고 미리보기에서만 줄여 보인다. 작은 미리보기를 늘리면 저장한 사진이 흐려진다. */
const RENDER_WIDTH = OUTPUT_WIDTH / PixelRatio.get();
const PHOTO_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };

const POSITION_LABELS = {
  default: 'share.optionDefault',
  top: 'share.positionTop',
  center: 'share.positionCenter',
  bottom: 'share.positionBottom',
} as const satisfies Record<CardPosition, TranslationKey>;
const ALIGN_LABELS = {
  default: 'share.optionDefault',
  left: 'share.alignLeft',
  center: 'share.alignCenter',
  right: 'share.alignRight',
} as const satisfies Record<CardAlign, TranslationKey>;

const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];

const COLOR_LABELS = {
  white: 'share.colorWhite',
  black: 'share.colorBlack',
  cream: 'share.colorCream',
  orange: 'share.colorOrange',
  sky: 'share.colorSky',
} as const satisfies Record<ElementColorKey, TranslationKey>;
const FONT_LABELS = {
  sans: 'share.fontSans',
  serif: 'share.fontSerif',
  thin: 'share.fontThin',
  heavy: 'share.fontHeavy',
} as const satisfies Record<ElementFontKey, TranslationKey>;
const PRESET_SEEDS = ['centerStack', 'bottomBar', 'editorial'] as const;
const ROUTE_STYLE_LABELS = {
  line: 'share.routeLine',
  map: 'share.routeMap',
  off: 'share.routeOff',
} as const satisfies Record<RouteStyle, TranslationKey>;
type PresetSeed = (typeof PRESET_SEEDS)[number];
const BACKGROUND_LABELS = {
  photo: 'share.backgroundPhoto',
  sky: 'share.backgroundSky',
  transparent: 'share.backgroundTransparent',
} as const satisfies Record<CardBackground, TranslationKey>;

export default function Share() {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [drive, setDrive] = useState<Drive | null>(() => getDrive(id));

  // 상세에서 제목을 고치고 다시 들어와도 최신 제목으로 카드를 만든다
  useFocusEffect(
    useCallback(() => {
      setDrive(getDrive(id));
    }, [id])
  );
  const points = useMemo(() => summarize(getPoints(id)).points, [id]);
  const insights = useMemo(() => driveInsights(points, fmt.units), [points, fmt.units]);

  const [photo, setPhoto] = useState<SharePhoto | null>(null);
  const [photoReady, setPhotoReady] = useState(true);
  const [photoTransform, setPhotoTransform] = useState<PhotoTransform>(DEFAULT_PHOTO_TRANSFORM);
  const [options, setOptions] = useState<ShareCardOptions>(DEFAULT_SHARE_OPTIONS);
  const [ratio, setRatio] = useState<RatioKey>('4:5');
  // 똥손용 기본 감성은 센터 스택. 사진만 넣으면 바로 인스타 감성이 된다.
  const [layout, setLayout] = useState<LayoutKey>('centerStack');
  const [lastPreset, setLastPreset] = useState<PresetSeed>('centerStack');
  // 저장한 내 템플릿이 있으면 자유 배치는 그 배치로 시작한다
  const [savedTemplate] = useState<FreeTemplate | null>(() => getShareTemplate());
  const [freeTemplate, setFreeTemplate] = useState<FreeTemplate | null>(savedTemplate);
  const [freeDirty, setFreeDirty] = useState(savedTemplate !== null);
  const [selectedElement, setSelectedElement] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const dragRef = useRef<{ id: string; x: number; y: number; size: ElementSize } | null>(null);
  // 카드에 그려진 요소의 실제 크기. 선택 상자, 스냅, 빈 자리 찾기가 함께 쓴다
  const [sizes, setSizes] = useState<Record<string, ElementSize>>({});
  // 저장한 템플릿의 경로 표시는 처음 들어올 때만 따른다. 끈 지도가 다시 켜지면 안 된다.
  const templateApplied = useRef(false);
  const mapLoaded = useRef(false);
  const markMapLoaded = useCallback((loaded: boolean) => {
    mapLoaded.current = loaded;
  }, []);
  // 지금까지 적용된 변환과, 마지막으로 반영한 이동 거리·배율
  const gestureRef = useRef<{ transform: PhotoTransform; x: number; y: number; scale: number; active: number } | null>(
    null
  );
  // 최고 속도는 공개 게시물에 남기기 민감할 수 있어 기본값에서 뺐다
  const [selected, setSelected] = useState<MetricKey[]>(['distance', 'time', 'avg']);
  const [busy, setBusy] = useState(false);
  // 편집 옵션은 나열하지 않고 탭으로 나눈다. 카드는 위에 고정된 채 한 번에 한 가지만 정한다.
  const [tab, setTab] = useState<'photo' | 'layout' | 'metrics' | 'customize'>('layout');
  const [hasCover, setHasCover] = useState(() => getDriveCover(id) !== null);

  if (!drive) return <Text style={styles.section}>{t('common.notFound')}</Text>;

  // 고정된 카드 아래로 옵션이 함께 보이도록 높이를 제한한다
  const width = Math.min(window.width - 32, window.height * 0.36 * RATIOS[ratio]);
  const height = width / RATIOS[ratio];
  const available = allMetrics(drive, insights, i18n);
  const { max } = LAYOUTS[layout];
  const thumbValues = available.slice(0, 3).map((m) => m.value);
  // 고른 순서를 지켜 첫 지표가 크게 나오게 한다
  const metrics = selected.flatMap((k) => available.find((m) => m.key === k) ?? []).slice(0, max);
  const free = layout === 'free';
  const showsMap = options.routeStyle === 'map' && (free || layout === 'centerStack');
  const seed = () =>
    seedFreeTemplate(lastPreset, selected, lastPreset === 'editorial' ? editorialColor(options, !!photo) : 'white');
  const baseTemplate = freeTemplate ?? seed();
  const shownTemplate = options.routeStyle === 'map' ? withMapScale(baseTemplate) : baseTemplate;
  const elementList = [
    { id: 'title', label: t('share.freeTitle') },
    ...metrics.map((m) => ({ id: metricElementId(m.key), label: m.label })),
    { id: 'route', label: t('share.freeRoute') },
    { id: 'brand', label: t('share.freeBrand') },
  ];
  const selectedEl = selectedElement ? shownTemplate.elements[selectedElement] : undefined;

  /** 자리가 없는 지표를 빈 곳에 넣는다. 빈 곳이 없어 가운데에 둔 지표는 바로 끌 수 있게 선택한다. */
  const placeMetrics = (template: FreeTemplate, keys: MetricKey[]) => {
    const placed = placeNewMetrics(template, {
      metricKeys: keys.filter((k) => available.some((m) => m.key === k)).slice(0, LAYOUTS.free.max),
      sizes,
      cardRatio: RATIOS[ratio],
      ignore: [
        ...(options.showTitle ? [] : ['title']),
        ...(options.showBrand ? [] : ['brand']),
        ...(options.routeStyle === 'off' ? ['route'] : []),
      ],
    });
    setFreeTemplate(placed.template);
    if (placed.centered) setSelectedElement(placed.centered);
  };

  const chooseLayout = (key: LayoutKey) => {
    if (key === 'free') {
      // 프리셋 감성에서 넘어오면 그 배치를 시작점으로 자유롭게 옮긴다
      placeMetrics(freeDirty && freeTemplate ? freeTemplate : seed(), selected);
      if (!templateApplied.current && savedTemplate?.routeStyle) {
        const { routeStyle } = savedTemplate;
        setOptions((o) => ({ ...o, routeStyle }));
      }
      templateApplied.current = true;
    }
    if ((PRESET_SEEDS as readonly string[]).includes(key)) setLastPreset(key as PresetSeed);
    setLayout(key);
  };

  const patchElement = (id: string, patch: Parameters<typeof updateElement>[2]) => {
    setFreeTemplate((current) => updateElement(current ?? shownTemplate, id, patch));
    setFreeDirty(true);
  };

  /** 경로 표시를 고르면 숨겨 둔 경로도 함께 보여준다. 눌러도 카드가 그대로면 헷갈린다. */
  const chooseRouteStyle = (key: RouteStyle) => {
    setOptions((o) => ({ ...o, routeStyle: key }));
    if (free && key !== 'off' && shownTemplate.elements.route?.hidden) patchElement('route', { hidden: false });
  };

  /** 카드에 놓인 요소의 중심과 크기 (카드 비율) */
  const elementBox = (id: string) => {
    const e = shownTemplate.elements[id];
    if (!e) return null;
    const { w, h } = sizes[id] ?? estimateSize(id, e.scale, RATIOS[ratio]);
    return { x: centerX(e, w), y: e.y, w, h };
  };

  const measureElement = (id: string, size: ElementSize) =>
    setSizes((current) => {
      const old = current[id];
      return old && Math.abs(old.w - size.w) < 0.001 && Math.abs(old.h - size.h) < 0.001
        ? current
        : { ...current, [id]: size };
    });

  /** 처음 배치의 자리로 되돌린다 */
  const resetElement = (id: string) => {
    const start = seed().elements[id];
    if (start) patchElement(id, { x: start.x, y: start.y, align: start.align });
  };

  /** 눌린 자리(미리보기 좌표)에 있는 요소. 겹치면 가장 작은 상자를 고른다. */
  const elementAt = (px: number, py: number): string | null => {
    const fx = px / width;
    const fy = py / height;
    let best: { id: string; area: number } | null = null;
    for (const { id } of elementList) {
      const e = shownTemplate.elements[id];
      const box = elementBox(id);
      if (!e || !box || e.hidden) continue;
      if (id === 'title' && !options.showTitle) continue;
      if (id === 'brand' && !options.showBrand) continue;
      if (id === 'route' && options.routeStyle === 'off') continue;
      if (Math.abs(fx - box.x) <= Math.max(box.w, 0.12) / 2 && Math.abs(fy - box.y) <= Math.max(box.h, 0.07) / 2) {
        const area = box.w * box.h;
        if (!best || area < best.area) best = { id, area };
      }
    }
    return best?.id ?? null;
  };

  const positions = availablePositions(layout, {
    ratio: RATIOS[ratio],
    count: metrics.length,
    showTitle: options.showTitle,
  });
  const aligns = availableAligns(layout);
  // 고른 값이 숨겨지는 조합으로 바뀌면 기본값으로 되돌린다
  if (!positions.includes(options.position) || !aligns.includes(options.align)) {
    setOptions({
      ...options,
      position: positions.includes(options.position) ? options.position : 'default',
      align: aligns.includes(options.align) ? options.align : 'default',
    });
  }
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
    gestureRef.current ??= { transform: shownTransform, x: 0, y: 0, scale: 1, active: 0 };
    Object.assign(gestureRef.current, reset);
    gestureRef.current.active += 1;
  };

  const endGesture = () => {
    const g = gestureRef.current;
    if (!g) return;
    g.active -= 1;
    if (g.active <= 0) gestureRef.current = null;
  };

  // 제스처 콜백은 렌더링이 아니라 터치 이벤트에서 실행된다
  /* eslint-disable react-hooks/refs */
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(!!photo || free)
    .minDistance(2)
    .onBegin((e) => {
      // 자유 배치에서는 요소를 잡으면 요소가, 빈 곳을 잡으면 사진이 움직인다
      const hit = free ? elementAt(e.x, e.y) : null;
      const box = hit ? elementBox(hit) : null;
      if (hit && box) {
        dragRef.current = { id: hit, x: box.x, y: box.y, size: { w: box.w, h: box.h } };
        setSelectedElement(hit);
        setTab('customize');
      } else {
        dragRef.current = null;
        beginGesture({ x: 0, y: 0 });
      }
    })
    .onUpdate((e) => {
      const drag = dragRef.current;
      if (drag) {
        const snapped = snapPosition(
          drag.x + e.translationX / width,
          drag.y + e.translationY / height,
          drag.size
        );
        const { align } = shownTemplate.elements[drag.id];
        setGuides({ x: snapped.guideX, y: snapped.guideY });
        patchElement(drag.id, { x: anchorX(snapped.x, align, drag.size.w), y: snapped.y });
      } else {
        panBy(e.translationX, e.translationY);
      }
    })
    .onFinalize(() => {
      setGuides({ x: null, y: null });
      // 요소를 끌었을 때는 사진 제스처를 시작하지 않았으니, 함께 하던 두 손가락 확대를 끝내지 않는다
      if (dragRef.current) dragRef.current = null;
      else endGesture();
    });

  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .enabled(!!photo)
    .onBegin(() => beginGesture({ scale: 1 }))
    .onUpdate((e) => pinchBy(e.scale, e.focalX, e.focalY))
    .onFinalize(() => endGesture());

  const doubleTap = Gesture.Tap()
    .runOnJS(true)
    .enabled(!!photo || free)
    .numberOfTaps(2)
    .maxDistance(24)
    .onEnd((e) => {
      const hit = free ? elementAt(e.x, e.y) : null;
      if (hit) {
        resetElement(hit);
      } else {
        setPhotoTransform(DEFAULT_PHOTO_TRANSFORM);
      }
    });

  const singleTap = Gesture.Tap()
    .runOnJS(true)
    .enabled(free)
    .maxDistance(24)
    .onEnd((e) => {
      const hit = elementAt(e.x, e.y);
      setSelectedElement(hit);
      if (hit) setTab('customize');
    });

  const photoGesture = Gesture.Simultaneous(pan, pinch, Gesture.Exclusive(doubleTap, singleTap));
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
    const transparent = options.background === 'transparent';
    return captureRef(cardRef, {
      // 투명 스티커는 PNG여야 투명도가 남는다
      format: transparent ? 'png' : 'jpg',
      quality: transparent ? 1 : 0.95,
      width: OUTPUT_WIDTH / scale,
      height: Math.round(OUTPUT_WIDTH / RATIOS[ratio]) / scale,
    });
  };

  // 카드를 만들면(저장·공유) 그 카드가 홈 커버가 된다. 커버 저장이 실패해도 공유·저장은 계속한다.
  const captureAsCover = async () => {
    // 지도 타일이 덜 그려진 채 찍히지 않게 잠시 기다린다. 인터넷이 느려도 저장은 막지 않는다.
    for (let i = 0; showsMap && !mapLoaded.current && i < 30; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const uri = await capture();
    // 투명 카드는 홈 커버로 쓰면 배경이 비어 보이므로 기존 커버를 유지한다
    if (options.background === 'transparent') return uri;
    const showsTitle = options.showTitle && !(free && shownTemplate.elements.title?.hidden);
    try {
      await saveDriveCover(id, ratio, uri.startsWith('file://') ? uri : `file://${uri}`, showsTitle);
      setHasCover(true);
    } catch (e) {
      console.warn(e);
    }
    return uri;
  };

  const share = () =>
    run(async () => {
      const uri = await captureAsCover();
      const transparent = options.background === 'transparent';
      await Sharing.shareAsync(uri.startsWith('file://') ? uri : `file://${uri}`, {
        mimeType: transparent ? 'image/png' : 'image/jpeg',
        UTI: transparent ? 'public.png' : 'public.jpeg',
      });
    });

  const save = () =>
    run(async () => {
      // 사진 권한이 없어도 카드는 만들어진 것이므로 커버부터 적용한다
      const uri = await captureAsCover();
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        Alert.alert(t('share.photosTitle'), t('share.photosBody'));
        return;
      }
      await MediaLibrary.Asset.create(uri.startsWith('file://') ? uri : `file://${uri}`);
      Alert.alert(t('share.saved'));
    });

  /**
   * 인스타 스토리로 바로 공유한다. 투명 배경이면 스티커로, 아니면 배경 이미지로 넘긴다.
   * Meta App ID가 없거나 인스타가 없으면 일반 공유 시트로 넘기고 안내한다.
   */
  const shareStory = () =>
    run(async () => {
      const uri = await captureAsCover();
      const fileUri = uri.startsWith('file://') ? uri : `file://${uri}`;
      const transparent = options.background === 'transparent';
      const appId = Constants.expoConfig?.extra?.metaAppId as string | undefined;
      const fallback = async () => {
        await Sharing.shareAsync(fileUri, {
          mimeType: transparent ? 'image/png' : 'image/jpeg',
          UTI: transparent ? 'public.png' : 'public.jpeg',
        });
        Alert.alert(t('share.storyFallback'));
      };
      if (!appId) return fallback();
      // Android는 인스타가 없으면 라이브러리가 Play 스토어를 열어 버리므로 먼저 확인한다
      const installed =
        Platform.OS === 'ios'
          ? await Linking.canOpenURL('instagram-stories://share')
          : (await RNShare.isPackageInstalled('com.instagram.android')).isInstalled;
      if (!installed) return fallback();
      try {
        await RNShare.shareSingle({
          social: Social.InstagramStories,
          appId,
          ...(transparent
            ? { stickerImage: fileUri, backgroundTopColor: '#2B1B3A', backgroundBottomColor: '#17121D' }
            : { backgroundImage: fileUri }),
        });
      } catch (e) {
        console.warn(e);
        await fallback();
      }
    });

  const resetCover = () => {
    if (deleteDriveCover(id)) setHasCover(false);
  };

  const toggle = (key: MetricKey) => {
    const next = selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key];
    setSelected(next);
    if (free) placeMetrics(shownTemplate, next);
  };

  return (
    <View style={{ flex: 1 }}>
      {/* 꾸미는 동안 결과가 계속 보이도록 카드는 스크롤 밖에 고정한다 */}
      <View style={styles.preview}>
        <GestureDetector gesture={photoGesture}>
          <View style={{ width, height }}>
            {/* 투명 미리보기용 체크무늬. 캡처되는 카드 밖에 있어 결과물에는 들어가지 않는다. */}
            {options.background === 'transparent' && (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.checker]}>
                {Array.from({ length: 96 }, (_, i) => (
                  <View key={i} style={[styles.checkerCell, i % 2 === Math.floor(i / 8) % 2 && styles.checkerDark]} />
                ))}
              </View>
            )}
            <View style={{ width: RENDER_WIDTH, transform: [{ scale: width / RENDER_WIDTH }], transformOrigin: 'top left' }}>
              <ShareCard
                ref={cardRef}
                drive={drive}
                photo={photo}
                photoTransform={shownTransform}
                options={options}
                freeTemplate={shownTemplate}
                metrics={metrics}
                layout={layout}
                width={RENDER_WIDTH}
                height={RENDER_WIDTH / RATIOS[ratio]}
                onPhotoLoad={() => setPhotoReady(true)}
                onMapLoad={markMapLoaded}
                onElementSize={measureElement}
              />
            </View>
          </View>
        </GestureDetector>
        {/* 선택 상자와 스냅 가이드는 캡처되는 카드 밖에 그려 결과물에 남지 않는다 */}
        {free && guides.x !== null && (
          <View pointerEvents="none" style={[styles.guideV, { left: (window.width - width) / 2 + guides.x * width, top: 8, height }]} />
        )}
        {free && guides.y !== null && (
          <View pointerEvents="none" style={[styles.guideH, { top: 8 + guides.y * height, left: (window.width - width) / 2, width }]} />
        )}
        {free &&
          selectedElement &&
          selectedEl &&
          !selectedEl.hidden &&
          (() => {
            const box = elementBox(selectedElement);
            if (!box) return null;
            return (
              <View
                pointerEvents="none"
                style={[
                  styles.selection,
                  {
                    left: (window.width - width) / 2 + (box.x - box.w / 2) * width,
                    top: 8 + (box.y - box.h / 2) * height,
                    width: box.w * width,
                    height: box.h * height,
                  },
                ]}
              />
            );
          })()}
      </View>

      {/* 카드 위에는 아무것도 얹지 않는다. 얹으면 제목이 가려지고 그 아래 요소를 누를 수 없다. */}
      <View style={styles.ratioRow}>
        <View style={styles.ratioBar}>
          {keysOf(RATIOS).map((k) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityState={{ selected: ratio === k }}
              accessibilityLabel={`${t('share.ratio')} ${k}`}
              hitSlop={{ top: 6, bottom: 6 }}
              onPress={() => setRatio(k)}
              style={[styles.ratioChip, ratio === k && styles.ratioChipSelected]}>
              <Text style={[styles.ratioLabel, ratio === k && styles.ratioLabelSelected]}>{k}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* 저장·공유는 항상 보이는 자리에 고정한다 */}
      <View style={styles.actions}>
        <Button label={t('share.save')} variant="secondary" onPress={save} disabled={busy || !photoReady} style={styles.half} />
        <Button label={t('share.share')} onPress={share} disabled={busy || !photoReady} style={styles.half} />
        <Button label={t('share.story')} variant="secondary" onPress={shareStory} disabled={busy || !photoReady} style={styles.half} />
      </View>

      {/* 패널 안에서만 스크롤한다. 카드와 탭은 고정이라 결과가 사라지지 않는다. */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.panel}>
        {tab === 'photo' && (
          <>
          {free ? (
            <Text style={[styles.hint, { textAlign: 'center' }]}>{t('share.freeHint')}</Text>
          ) : photo ? (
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
          <Text style={[styles.hint, { textAlign: 'center', marginTop: 28 }]}>{t('share.homeCoverHint')}</Text>
          {hasCover && (
            <View style={[styles.row, { justifyContent: 'center', marginTop: 8 }]}>
              <Chip label={t('share.resetHomeCover')} selected={false} onPress={resetCover} />
            </View>
          )}
          </>
        )}
        {tab === 'layout' && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbRow}>
              {keysOf(LAYOUTS).map((k) => (
                <LayoutThumb
                  key={k}
                  layout={k}
                  label={t(LAYOUTS[k].label)}
                  selected={layout === k}
                  startedAt={drive.startedAt}
                  route={drive.route}
                  values={thumbValues}
                  onPress={() => chooseLayout(k)}
                />
              ))}
            </ScrollView>
            {free && <Text style={[styles.hint, { textAlign: 'center' }]}>{t('share.freeHint')}</Text>}
          </>
        )}
        {tab === 'metrics' && (
          <>
          <View style={styles.row}>
            {available.map(({ key, label }) => (
              <Chip key={key} label={label} selected={selected.includes(key)} onPress={() => toggle(key)} />
            ))}
          </View>

          <Text style={styles.hint}>{t('share.metricsHint', { max })}</Text>

          </>
        )}
        {tab === 'customize' && (
          <>
          {free && (
            <>
              <Text style={styles.subSection}>{t('share.freeElement')}</Text>
              <View style={styles.row}>
                {elementList.map(({ id, label }) => (
                  <Chip
                    key={id}
                    label={label}
                    selected={selectedElement === id}
                    onPress={() => setSelectedElement(id)}
                  />
                ))}
              </View>

              {selectedElement && selectedEl && (
                <>
                  <Text style={styles.subSection}>{t('share.freeSize')}</Text>
                  <View style={styles.row}>
                    <Chip
                      label="−"
                      selected={false}
                      onPress={() => patchElement(selectedElement, { scale: selectedEl.scale - 0.1 })}
                    />
                    <Chip label={`${Math.round(selectedEl.scale * 100)}%`} selected onPress={() => {}} />
                    <Chip
                      label="+"
                      selected={false}
                      onPress={() => patchElement(selectedElement, { scale: selectedEl.scale + 0.1 })}
                    />
                  </View>

                  <Text style={styles.subSection}>{t('share.freeColor')}</Text>
                  <View style={styles.row}>
                    {keysOf(ELEMENT_COLORS).map((key) => (
                      <Chip
                        key={key}
                        label={t(COLOR_LABELS[key])}
                        selected={selectedEl.color === key}
                        onPress={() => patchElement(selectedElement, { color: key })}
                      />
                    ))}
                  </View>

                  {selectedElement !== 'route' && (
                    <>
                      <Text style={styles.subSection}>{t('share.freeFont')}</Text>
                      <View style={styles.row}>
                        {ELEMENT_FONTS.map((key) => (
                          <Chip
                            key={key}
                            label={t(FONT_LABELS[key])}
                            selected={selectedEl.font === key}
                            onPress={() => patchElement(selectedElement, { font: key })}
                          />
                        ))}
                      </View>

                      <Text style={styles.subSection}>{t('share.align')}</Text>
                      <View style={styles.row}>
                        {(['left', 'center', 'right'] as ElementAlign[]).map((key) => (
                          <Chip
                            key={key}
                            label={t(ALIGN_LABELS[key])}
                            selected={selectedEl.align === key}
                            onPress={() => {
                              // 정렬만 바꾸고 보이는 자리는 그대로 둔다
                              const box = elementBox(selectedElement);
                              if (box) patchElement(selectedElement, { align: key, x: anchorX(box.x, key, box.w) });
                            }}
                          />
                        ))}
                      </View>
                    </>
                  )}

                  <Text style={styles.subSection}>{t('share.freeOpacity')}</Text>
                  <View style={styles.row}>
                    {[1, 0.7, 0.4].map((value) => (
                      <Chip
                        key={value}
                        label={`${Math.round(value * 100)}%`}
                        selected={Math.abs(selectedEl.opacity - value) < 0.01}
                        onPress={() => patchElement(selectedElement, { opacity: value })}
                      />
                    ))}
                  </View>

                  <View style={[styles.row, { marginTop: 14 }]}>
                    <Chip
                      label={t(selectedEl.hidden ? 'share.freeShow' : 'share.freeHide')}
                      selected={selectedEl.hidden}
                      onPress={() => patchElement(selectedElement, { hidden: !selectedEl.hidden })}
                    />
                    <Chip
                      label={t('share.freeResetElement')}
                      selected={false}
                      onPress={() => resetElement(selectedElement)}
                    />
                  </View>
                </>
              )}

              <View style={[styles.row, { marginTop: 16 }]}>
                <Chip
                  label={t('share.freeSaveTemplate')}
                  selected={false}
                  onPress={() => {
                    saveShareTemplate({ ...shownTemplate, routeStyle: options.routeStyle });
                    Alert.alert(t('share.freeSavedTemplate'));
                  }}
                />
                <Chip
                  label={t('share.freeResetPreset')}
                  selected={false}
                  onPress={() => {
                    placeMetrics(seed(), selected);
                    setFreeDirty(false);
                  }}
                />
              </View>
            </>
          )}


          <Text style={styles.subSection}>{t('share.background')}</Text>
          <View style={styles.row}>
            {keysOf(BACKGROUND_LABELS).map((key) => (
              <Chip
                key={key}
                label={t(BACKGROUND_LABELS[key])}
                selected={options.background === key}
                onPress={() => setOptions((o) => ({ ...o, background: key }))}
              />
            ))}
          </View>
          {options.background === 'transparent' && <Text style={styles.hint}>{t('share.backgroundTransparentHint')}</Text>}

          {positions.length > 1 && (
            <>
              <Text style={styles.subSection}>{t('share.position')}</Text>
              <View style={styles.row}>
                {positions.map((key) => (
                  <Chip
                    key={key}
                    label={t(POSITION_LABELS[key])}
                    selected={options.position === key}
                    onPress={() => setOptions((o) => ({ ...o, position: key }))}
                  />
                ))}
              </View>
            </>
          )}

          {aligns.length > 1 && (
            <>
              <Text style={styles.subSection}>{t('share.align')}</Text>
              <View style={styles.row}>
                {aligns.map((key) => (
                  <Chip
                    key={key}
                    label={t(ALIGN_LABELS[key])}
                    selected={options.align === key}
                    onPress={() => setOptions((o) => ({ ...o, align: key }))}
                  />
                ))}
              </View>
            </>
          )}

          {options.background !== 'transparent' && (
            <>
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

            </>
          )}

          {layout === 'editorial' && (
            <>
              <Text style={styles.subSection}>{t('share.textColor')}</Text>
              <View style={styles.row}>
                {(['black', 'white'] as const).map((key) => (
                  <Chip
                    key={key}
                    label={t(COLOR_LABELS[key])}
                    selected={editorialColor(options, !!photo) === key}
                    onPress={() => setOptions((o) => ({ ...o, textColor: key }))}
                  />
                ))}
              </View>
            </>
          )}

          {(layout === 'centerStack' || free) && (
            <>
              <Text style={styles.subSection}>{t('share.routeStyle')}</Text>
              <View style={styles.row}>
                {ROUTE_STYLES.map((key) => (
                  <Chip
                    key={key}
                    label={t(ROUTE_STYLE_LABELS[key])}
                    selected={options.routeStyle === key}
                    onPress={() => chooseRouteStyle(key)}
                  />
                ))}
              </View>
              {options.routeStyle === 'map' && <Text style={styles.hint}>{t('share.routeMapHint')}</Text>}
            </>
          )}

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

          </>
        )}
      </ScrollView>

      <View style={[styles.tabBar, { paddingBottom: insets.bottom }]}>
        {(
          [
            ['photo', t('share.tabPhoto')],
            ['layout', t('share.layout')],
            ['metrics', t('share.metrics')],
            ['customize', t('share.customize')],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            onPress={() => setTab(key)}
            style={styles.tab}>
            <Text style={[styles.tabLabel, tab === key && styles.tabLabelSelected]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center', paddingTop: 8, paddingBottom: 10 },
  ratioRow: { alignItems: 'center', paddingBottom: 10 },
  ratioBar: { flexDirection: 'row', gap: 2, padding: 3, borderRadius: 999, backgroundColor: colors.surface },
  ratioChip: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 999 },
  ratioChipSelected: { backgroundColor: colors.cream },
  ratioLabel: { color: colors.text, fontFamily: fonts.semiBold, fontSize: 12 },
  ratioLabelSelected: { color: colors.ink },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  panel: { padding: 16, paddingTop: 8, paddingBottom: 20 },
  thumbRow: { gap: 10, paddingVertical: 4, paddingHorizontal: 2 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.bgElevated,
  },
  tab: { flex: 1, alignItems: 'center', paddingTop: 12, paddingBottom: 10, minHeight: 48 },
  tabLabel: { color: colors.muted, fontFamily: fonts.semiBold, fontSize: 13 },
  tabLabelSelected: { color: colors.accentSoft, fontFamily: fonts.bold },
  section: { color: colors.text, fontSize: 15, fontFamily: fonts.bold, marginTop: 20, marginBottom: 10 },
  subSection: { color: colors.muted, fontSize: 13, fontFamily: fonts.semiBold, marginTop: 12, marginBottom: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, marginTop: 10 },
  half: { flex: 1 },
  checker: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#3A3444' },
  checkerCell: { width: '12.5%', height: '8.34%' },
  checkerDark: { backgroundColor: '#2A2434' },
  guideV: { position: 'absolute', width: 1, backgroundColor: colors.accent, opacity: 0.8 },
  guideH: { position: 'absolute', height: 1, backgroundColor: colors.accent, opacity: 0.8 },
  selection: {
    position: 'absolute',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    borderRadius: 6,
  },
});
