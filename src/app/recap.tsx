import { useTypeface } from '@shopify/react-native-skia';
import { useKeepAwake } from 'expo-keep-awake';
import * as MediaLibrary from 'expo-media-library';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Switch,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';

import { Text } from '@/components/Text';
import { DrivePicker } from '@/components/DrivePicker';
import { DayRangePicker, type PickedDays } from '@/components/DayRangePicker';
import { RecapPreview, type RecapPreviewHandle } from '@/components/RecapPreview';
import { Button, Chip } from '@/components/ui';
import { getRecapStyle, listDrives, saveRecapStyle } from '@/lib/db';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { openInstagramStory } from '@/lib/instagramStory';
import { dayRange, periodRange, pickedSource, SCENE, type RecapSource } from '@/lib/recap';
import { buildScene, loadRecapMap, periodLabel, prepareRecap, type PreparedRecap, type RecapMap, type RecapScene } from '@/lib/recapScene';
import {
  applyPreset,
  cleanText,
  DEFAULT_RECAP_STYLE,
  GLOWS,
  isPresetChanged,
  LOOKS,
  MAX_COMMENT,
  MAX_TITLE,
  NUMBER_MOTIONS,
  PARTICLES,
  RECAP_PRESETS,
  ROUTE_COLORS,
  ROUTE_PALETTE,
  SHADES,
  type NumberMotion,
  type RecapGlow,
  type RecapParticles,
  type RecapPreset,
  type RecapShade,
  type RecapStyle,
  type RouteColor,
} from '@/lib/recapStyle';
import { clearRecapVideos, createRecapVideo, type RecapVideo } from '@/lib/recapVideo';
import { colors, fonts } from '@/theme';

/** 시험용. 만드는 데 걸린 시간과 파일 크기를 화면에 적는다. */
const SHOW_TIMING = process.env.EXPO_PUBLIC_RECAP_TIMING === '1';

const TABS = ['style', 'color', 'effect', 'text'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS = {
  style: 'recap.tabStyle',
  color: 'recap.tabColor',
  effect: 'recap.tabEffect',
  text: 'recap.tabText',
} as const satisfies Record<Tab, TranslationKey>;
const SOURCES = ['thisMonth', 'lastMonth', 'custom', 'picked'] as const;
type Source = (typeof SOURCES)[number];
const SOURCE_LABELS = {
  thisMonth: 'recap.thisMonth',
  lastMonth: 'recap.lastMonth',
  custom: 'recap.custom',
  picked: 'recap.pickDrives',
} as const satisfies Record<Source, TranslationKey>;
const PRESET_LABELS = {
  plain: ['recap.presetPlain', 'recap.presetPlainHint'],
  classic: ['recap.presetClassic', 'recap.presetClassicHint'],
  vivid: ['recap.presetVivid', 'recap.presetVividHint'],
} as const satisfies Record<RecapPreset, [TranslationKey, TranslationKey]>;
const COLOR_LABELS = {
  orange: 'recap.colorOrange',
  white: 'recap.colorWhite',
  mint: 'recap.colorMint',
  pink: 'recap.colorPink',
  yellow: 'recap.colorYellow',
  blue: 'recap.colorBlue',
} as const satisfies Record<RouteColor, TranslationKey>;
const SHADE_LABELS = {
  light: 'recap.shadeLight',
  normal: 'recap.shadeNormal',
  dark: 'recap.shadeDark',
} as const satisfies Record<RecapShade, TranslationKey>;
const GLOW_LABELS = {
  none: 'recap.glowNone',
  weak: 'recap.glowWeak',
  normal: 'recap.glowNormal',
  strong: 'recap.glowStrong',
} as const satisfies Record<RecapGlow, TranslationKey>;
const PARTICLE_LABELS = {
  none: 'recap.particlesNone',
  sparkle: 'recap.particlesSparkle',
  light: 'recap.particlesLight',
} as const satisfies Record<RecapParticles, TranslationKey>;
const NUMBER_LABELS = { soft: 'recap.numbersSoft', pop: 'recap.numbersPop' } as const satisfies Record<NumberMotion, TranslationKey>;

type Loaded<T> = Partial<Record<string, T | 'failed'>>;

/** 앱이 다시 화면에 나올 때까지 기다린다 */
const untilActive = () =>
  new Promise<void>((resolve) => {
    if (AppState.currentState === 'active') return resolve();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      sub.remove();
      resolve();
    });
  });

export default function Recap() {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const params = useLocalSearchParams<{ period?: string; drives?: string }>();
  const typeface = useTypeface(require('pretendard/dist/public/static/Pretendard-ExtraBold.otf'));
  const [tab, setTab] = useState<Tab>('style');
  // 무엇으로 만들지는 다음 리캡에 남기지 않는다. 들어온 곳에서 고른 것이 처음 값이다.
  const [step, setStep] = useState<'source' | 'edit'>('source');
  const [from, setFrom] = useState<Source>(params.drives ? 'picked' : params.period === 'thisMonth' ? 'thisMonth' : 'lastMonth');
  const [picked, setPicked] = useState<ReadonlySet<number>>(() => new Set((params.drives ?? '').split(',').filter(Boolean).map(Number)));
  const [picking, setPicking] = useState(false);
  const [days, setDays] = useState<PickedDays | null>(null);
  const [style, setStyle] = useState(getRecapStyle);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  // 기간을 오가거나 지도를 켰다 꺼도 다시 읽지 않는다
  const [recaps, setRecaps] = useState<Loaded<PreparedRecap | null>>({});
  const [maps, setMaps] = useState<Loaded<RecapMap>>({});
  const preview = useRef<RecapPreviewHandle>(null);
  const [playing, setPlaying] = useState(true);
  const [made, setMade] = useState<{ sceneId: number; video: RecapVideo } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const exporting = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [storyFallback, setStoryFallback] = useState(false);
  const [typing, setTyping] = useState(false);
  const panel = useRef<ScrollViewInstance>(null);
  /** 입력 중인 칸의 위치. 키보드가 올라와 자리가 좁아져도 보이게 한다. */
  const fieldY = useRef(0);
  const [speed, setSpeed] = useState('');
  useKeepAwake();

  const [now] = useState(() => new Date());
  const [drives] = useState(listDrives);
  const source = useMemo((): RecapSource | null => {
    if (from === 'picked') return pickedSource(drives, picked);
    if (from === 'custom') return days && { range: dayRange(days.first, days.last), ids: null };
    return { range: periodRange(from, now), ids: null };
  }, [from, picked, days, drives, now]);
  const key = source ? (source.ids?.join() ?? `${source.range.start}-${source.range.end}`) : '';
  const prepared = recaps[key];
  const map = maps[key];
  const ready = prepared && prepared !== 'failed' ? prepared : null;

  useEffect(() => {
    if (!source || prepared !== undefined) return;
    const controller = new AbortController();
    const finish = (r: PreparedRecap | null | 'failed') => {
      if (!controller.signal.aborted) setRecaps((all) => ({ ...all, [key]: r }));
    };
    prepareRecap(source, controller.signal)
      .then(finish)
      .catch((e) => {
        if (!controller.signal.aborted) console.warn(e);
        finish('failed');
      });
    return () => controller.abort();
  }, [source, key, prepared]);

  useEffect(() => {
    if (!ready || !typeface || !style.map || map !== undefined) return;
    const controller = new AbortController();
    const finish = (m: RecapMap | 'failed') => {
      if (!controller.signal.aborted) setMaps((all) => ({ ...all, [key]: m }));
    };
    loadRecapMap(ready, i18n, typeface, controller.signal, () => {})
      .then(finish)
      .catch((e) => {
        if (!controller.signal.aborted) console.warn(e);
        finish('failed');
      });
    return () => controller.abort();
  }, [ready, typeface, style.map, map, key, i18n]);

  const shownTitle = useDeferredValue(title);
  const shownComment = useDeferredValue(comment);
  const scene = useMemo(() => {
    if (!ready || !typeface || (style.map && map === undefined)) return null;
    return buildScene({
      prepared: ready,
      map: style.map && map && map !== 'failed' ? map : null,
      style,
      texts: { title: cleanText(shownTitle, MAX_TITLE), comment: cleanText(shownComment, MAX_COMMENT) },
      i18n,
      typeface,
    });
  }, [ready, typeface, map, style, shownTitle, shownComment, i18n]);

  useEffect(
    () => () => {
      exporting.current?.abort();
      clearRecapVideos();
    },
    []
  );

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      setTyping(true);
      // 좁아진 자리가 반영된 뒤에 옮긴다
      setTimeout(() => panel.current?.scrollTo({ y: fieldY.current }), 50);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const driveDays = useMemo(() => new Set(drives.map((d) => new Date(d.startedAt).toDateString())), [drives]);
  const pickedDistance = useMemo(
    () => fmt.distance(drives.reduce((s, d) => s + (picked.has(d.id) ? d.distanceM : 0), 0)),
    [drives, picked, fmt]
  );

  const change = (next: RecapStyle) => {
    setStyle(next);
    saveRecapStyle(next);
    setStoryFallback(false);
  };
  /** 움직여야 보이는 효과는 그리는 장면부터 다시 보여 준다 */
  const changeMotion = (next: RecapStyle) => {
    change(next);
    preview.current?.seek(SCENE.title, true);
  };
  const showTitle = () => preview.current?.seek(1.2, false);
  const focusField = (y: number) => {
    fieldY.current = y;
    if (typing) panel.current?.scrollTo({ y });
  };
  const showPoster = () => preview.current?.seek(Infinity, false);

  const togglePlaying = () => {
    if (!playing && preview.current?.ended()) preview.current.seek(0, true);
    else preview.current?.setPlaying(!playing);
  };
  const onPlaying = useCallback((value: boolean) => setPlaying(value), []);

  const onMeasure = useCallback((fps: number, ms: number) => setSpeed(`${fps.toFixed(0)}fps · ${ms.toFixed(1)}ms`), []);

  /** 지금 꾸민 그대로의 영상. 이미 만든 것이 있으면 다시 쓴다. 취소하면 null */
  const ensureVideo = async (target: RecapScene): Promise<RecapVideo | null> => {
    if (made?.sceneId === target.id) return made.video;
    preview.current?.setPlaying(false);
    for (;;) {
      const controller = new AbortController();
      exporting.current = controller;
      // 앱이 뒤로 가면 그래픽을 쓸 수 없어 멈추고, 돌아오면 처음부터 다시 만든다
      let hidden = false;
      const sub = AppState.addEventListener('change', (state) => {
        if (state !== 'background') return;
        hidden = true;
        controller.abort();
      });
      setProgress(0);
      try {
        const video = await createRecapVideo(target, controller.signal, (p) => {
          if (!controller.signal.aborted) setProgress(p);
        });
        setMade({ sceneId: target.id, video });
        return video;
      } catch (e) {
        if (!controller.signal.aborted) throw e;
        if (!hidden) return null;
        await untilActive();
      } finally {
        sub.remove();
        exporting.current = null;
        setProgress(null);
      }
    }
  };

  const run = async (action: (uri: string) => Promise<void>) => {
    if (!scene) return;
    setBusy(true);
    setStoryFallback(false);
    try {
      const video = await ensureVideo(scene);
      if (video) await action(video.uri);
    } catch (e) {
      console.warn(e);
      Alert.alert(t('share.failed'), t('common.retryLater'));
    } finally {
      setBusy(false);
    }
  };

  const openShareMenu = (uri: string) => Sharing.shareAsync(uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4' });

  const story = () =>
    run(async (uri) => {
      if (await openInstagramStory({ video: uri })) return;
      setStoryFallback(true);
      await openShareMenu(uri);
    });

  const save = () =>
    run(async (uri) => {
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        Alert.alert(t('share.photosTitle'), t('share.photosBody'));
        return;
      }
      await MediaLibrary.Asset.create(uri);
      Alert.alert(t('share.saved'));
    });

  // 키보드나 달력이 자리를 차지하면 미리보기를 줄인다
  const compact = typing || (step === 'source' && from === 'custom');
  const height = Math.round(Math.min(window.height * (compact ? 0.22 : 0.4), (window.width - 32) * (16 / 9)));
  const width = Math.round((height * 9) / 16);
  const mapFailed = style.map && map === 'failed' && !!ready;
  const sourceLabel = source ? periodLabel(source.range, fmt, now, source.range.start, !source.ids) : '';
  const defaultTitle = `${sourceLabel} ${t('recap.myDrives')}`.trim();

  const changeSource = (next: Source) => {
    setFrom(next);
    // 기간으로 돌아가면 직접 고른 기록은 푼다
    if (next !== 'picked') setPicked(new Set());
    setStoryFallback(false);
    preview.current?.seek(0, true);
  };
  const openPicker = () => {
    preview.current?.setPlaying(false);
    setPicking(true);
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={insets.top + 44}
      style={{ flex: 1 }}>
      <View style={styles.stage}>
        <View style={[styles.frame, { direction: 'ltr', width: width + 2, height: height + 2 }]}>
          {scene ? (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={t('recap.replay')} onPress={() => preview.current?.seek(0, true)}>
                <RecapPreview ref={preview} scene={scene} width={width} height={height} onPlaying={onPlaying} onMeasure={SHOW_TIMING ? onMeasure : undefined} />
              </Pressable>
              {progress === null && !compact && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(playing ? 'recap.pause' : 'recap.play')}
                  onPress={togglePlaying}
                  hitSlop={8}
                  style={styles.play}>
                  <Svg width={14} height={14} viewBox="0 0 14 14">
                    {playing ? (
                      <>
                        <Rect x={2} y={1} width={3.5} height={12} rx={1} fill={colors.text} />
                        <Rect x={8.5} y={1} width={3.5} height={12} rx={1} fill={colors.text} />
                      </>
                    ) : (
                      <Path d="M3 1.5v11l9-5.5z" fill={colors.text} />
                    )}
                  </Svg>
                </Pressable>
              )}
            </>
          ) : (
            <View style={styles.message}>
              <Text style={styles.messageTitle}>
                {t(!source || (from === 'custom' && days?.open && prepared === null) ? 'recap.customHint' : prepared === 'failed' ? 'recap.failed' : prepared === null ? 'recap.empty' : 'recap.loading')}
              </Text>
              {prepared === 'failed' && (
                <Chip label={t('recap.retry')} selected={false} onPress={() => setRecaps((all) => ({ ...all, [key]: undefined }))} />
              )}
            </View>
          )}
          {progress !== null && (
            <View style={[styles.message, styles.making]}>
              <View
                style={{ alignSelf: 'stretch', alignItems: 'center', gap: 12 }}
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={t('recap.making')}
                accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
                <Text style={styles.percent}>{Math.round(progress * 100)}%</Text>
                <View style={styles.track}>
                  <View style={[styles.bar, { width: `${progress * 100}%` }]} />
                </View>
                <Text style={styles.messageTitle}>{t('recap.making')}</Text>
                <Text style={styles.hint}>{t('recap.keepOpen')}</Text>
              </View>
              <Chip label={t('recap.cancel')} selected={false} onPress={() => exporting.current?.abort()} />
            </View>
          )}
        </View>
        {SHOW_TIMING && (
          <Text style={styles.hint}>
            {speed}
            {made?.sceneId === scene?.id && made ? ` · ${(made.video.ms / 1000).toFixed(1)}s · ${(made.video.bytes / 1e6).toFixed(1)}MB` : ''}
          </Text>
        )}
      </View>

      {mapFailed && (
        <View style={styles.notice}>
          <Text style={[styles.hint, { flex: 1, textAlign: 'left' }]}>{t('recap.mapFailed')}</Text>
          <Chip label={t('recap.retry')} selected={false} onPress={() => setMaps((all) => ({ ...all, [key]: undefined }))} />
        </View>
      )}

      <View style={[styles.editor, progress !== null && { opacity: 0.4 }]} pointerEvents={progress !== null ? 'none' : 'auto'}>
        {step === 'source' && (
          <ScrollView contentContainerStyle={styles.panel}>
            <Text accessibilityRole="header" style={styles.question}>
              {t('recap.sourceTitle')}
            </Text>
            <View style={styles.row}>
              {SOURCES.map((s) => (
                <Chip key={s} label={t(SOURCE_LABELS[s])} selected={s === from} onPress={() => (s === 'picked' ? openPicker() : changeSource(s))} />
              ))}
            </View>
            {from === 'custom' && (
              <DayRangePicker
                value={days}
                onChange={(d) => {
                  setDays(d);
                  changeSource('custom');
                }}
                hasDrive={(d) => driveDays.has(d.toDateString())}
              />
            )}
            {from === 'picked' && (
              <SourceRow title={t('recap.picked', { count: picked.size })} detail={`${sourceLabel} · ${pickedDistance.value} ${pickedDistance.unit}`} onPress={openPicker} />
            )}
          </ScrollView>
        )}
        {step === 'edit' && (
          <>
            <SourceRow
              title={from === 'picked' ? t('recap.picked', { count: picked.size }) : t(SOURCE_LABELS[from])}
              detail={sourceLabel}
              onPress={() => {
                Keyboard.dismiss();
                setStep('source');
              }}
              compact
            />
            <View style={styles.tabs} accessibilityRole="tablist">
              {TABS.map((k) => (
                <Pressable
                  key={k}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: k === tab }}
                  onPress={() => {
                    Keyboard.dismiss();
                    setTab(k);
                  }}
                  style={[styles.tab, k === tab && styles.tabSelected]}>
                  <Text style={[styles.tabText, k === tab && { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                    {t(TAB_LABELS[k])}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ScrollView ref={panel} key={tab} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled">
              {tab === 'style' && (
                <>
                  <View style={styles.presets}>
                    {RECAP_PRESETS.map((p) => (
                      <PresetCard key={p} preset={p} selected={p === style.preset} onPress={() => changeMotion(applyPreset(style, p))} />
                    ))}
                  </View>
                  {isPresetChanged(style) && <Text style={[styles.hint, { textAlign: 'left' }]}>{t('recap.presetChanged')}</Text>}
                </>
              )}
              {tab === 'color' && (
                <>
                  <Field label={t('recap.routeColor')}>
                    {ROUTE_COLORS.map((c) => (
                      <Pressable
                        key={c}
                        accessibilityRole="button"
                        accessibilityLabel={t(COLOR_LABELS[c])}
                        accessibilityState={{ selected: c === style.route }}
                        onPress={() => change({ ...style, route: c })}
                        style={[styles.swatch, c === style.route && { borderColor: colors.text }]}>
                        <View style={[styles.swatchFill, { backgroundColor: ROUTE_PALETTE[c].route }]} />
                      </Pressable>
                    ))}
                  </Field>
                  <ToggleRow label={t('recap.map')} hint={t('recap.mapHint')} value={style.map} onChange={(on) => change({ ...style, map: on })} />
                  <Choices label={t('recap.shade')} keys={SHADES} labels={SHADE_LABELS} value={style.shade} onChange={(shade) => change({ ...style, shade })} />
                </>
              )}
              {tab === 'effect' && (
                <>
                  <Choices label={t('recap.glow')} keys={GLOWS} labels={GLOW_LABELS} value={style.glow} onChange={(glow) => change({ ...style, glow })} />
                  <Choices
                    label={t('recap.particles')}
                    keys={PARTICLES}
                    labels={PARTICLE_LABELS}
                    value={style.particles}
                    onChange={(particles) => changeMotion({ ...style, particles })}
                  />
                  <Choices
                    label={t('recap.numbers')}
                    keys={NUMBER_MOTIONS}
                    labels={NUMBER_LABELS}
                    value={style.numbers}
                    onChange={(numbers) => changeMotion({ ...style, numbers })}
                  />
                </>
              )}
              {tab === 'text' && (
                <>
                  <TextField
                    label={t('recap.titleField')}
                    value={title}
                    max={MAX_TITLE}
                    placeholder={defaultTitle}
                    onFocus={(y) => {
                      showTitle();
                      focusField(y);
                    }}
                    onChange={setTitle}
                  />
                  <TextField
                    label={t('recap.commentField')}
                    value={comment}
                    max={MAX_COMMENT}
                    placeholder={t('recap.commentPlaceholder')}
                    onFocus={(y) => {
                      showPoster();
                      focusField(y);
                    }}
                    onChange={setComment}
                  />
                  <ToggleRow
                    label={t('recap.brand')}
                    value={style.brand}
                    onChange={(brand) => {
                      change({ ...style, brand });
                      showPoster();
                    }}
                  />
                </>
              )}
            </ScrollView>
          </>
        )}
      </View>

      {step === 'source' && (
        <View style={[styles.actions, { paddingBottom: insets.bottom + 12 }]}>
          <Button label={t('recap.next')} onPress={() => setStep('edit')} disabled={!ready} style={styles.story} />
        </View>
      )}
      {picking && (
        <DrivePicker
          drives={drives}
          initial={picked}
          onClose={() => {
            setPicking(false);
            preview.current?.setPlaying(true);
          }}
          onDone={(ids) => {
            setPicking(false);
            setPicked(ids);
            changeSource('picked');
          }}
        />
      )}
      {step === 'edit' && !typing && (
        <>
          {storyFallback && <Text style={styles.hint}>{t('share.storyFallback')}</Text>}
          <View style={[styles.actions, { paddingBottom: insets.bottom + 12 }]}>
            <Button label={t('share.story')} onPress={story} disabled={!scene || busy} style={styles.story} />
            <Button label={t('share.save')} variant="secondary" onPress={save} disabled={!scene || busy} style={styles.action} />
            <Button label={t('share.share')} variant="secondary" onPress={() => run(openShareMenu)} disabled={!scene || busy} style={styles.action} />
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

/** 지금 고른 것과 바꾸기 버튼 */
function SourceRow({ title, detail, onPress, compact }: { title: string; detail: string; onPress: () => void; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <View style={[styles.source, compact && styles.sourceCompact]}>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={compact ? 1 : undefined} style={styles.toggleLabel}>
          {title}
        </Text>
        <Text numberOfLines={compact ? 1 : undefined} style={styles.toggleHint}>
          {detail}
        </Text>
      </View>
      <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={styles.change}>
        <Text style={styles.changeText}>{t('recap.change')}</Text>
      </Pressable>
    </View>
  );
}

function PresetCard({ preset, selected, onPress }: { preset: RecapPreset; selected: boolean; onPress: () => void }) {
  const { t } = useI18n();
  const look = LOOKS[preset];
  const [name, hint] = PRESET_LABELS[preset];
  const route = ROUTE_PALETTE[applyPreset(DEFAULT_RECAP_STYLE, preset).route].route;
  const path = 'M12 40 C 26 14, 40 46, 54 26 S 78 16, 88 12';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t(name)}. ${t(hint)}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.preset, selected && styles.presetSelected]}>
      <Svg width="100%" height={52} viewBox="0 0 100 52" preserveAspectRatio="xMidYMid slice">
        <Rect width={100} height={52} fill={look.wash?.[1] ?? look.center ?? look.bg} />
        {preset !== 'plain' && <Path d={path} stroke={route} strokeOpacity={0.35} strokeWidth={preset === 'vivid' ? 12 : 8} strokeLinecap="round" fill="none" />}
        <Path d={path} stroke={route} strokeWidth={preset === 'plain' ? 1.5 : 3.5} strokeLinecap="round" fill="none" />
        {look.neon && <Path d={path} stroke="#FFFFFF" strokeWidth={1.2} strokeLinecap="round" fill="none" />}
      </Svg>
      <View style={styles.presetBody}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={styles.presetName}>{t(name)}</Text>
        <Text style={styles.presetHint}>{t(hint)}</Text>
      </View>
    </Pressable>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.row}>{children}</View>
    </View>
  );
}

function Choices<K extends string>({
  label,
  keys,
  labels,
  value,
  onChange,
}: {
  label: string;
  keys: readonly K[];
  labels: Record<K, TranslationKey>;
  value: K;
  onChange: (key: K) => void;
}) {
  const { t } = useI18n();
  return (
    <Field label={label}>
      {keys.map((k) => (
        <Chip key={k} label={t(labels[k])} selected={k === value} onPress={() => onChange(k)} />
      ))}
    </Field>
  );
}

function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {hint && <Text style={styles.toggleHint}>{hint}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: colors.accent, false: colors.surface }}
        thumbColor={colors.text}
      />
    </View>
  );
}

function TextField({
  label,
  value,
  max,
  placeholder,
  onFocus,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  placeholder: string;
  onFocus: (y: number) => void;
  onChange: (text: string) => void;
}) {
  const top = useRef(0);
  return (
    <View onLayout={(e) => (top.current = e.nativeEvent.layout.y)}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={styles.fieldLabel}>{label}</Text>
        <Text style={styles.toggleHint}>
          {[...value].length}/{max}
        </Text>
      </View>
      <TextInput
        accessibilityLabel={label}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        onFocus={() => onFocus(Math.max(0, top.current - 10))}
        onChangeText={onChange}
        returnKeyType="done"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', paddingVertical: 6 },
  frame: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  play: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.glass,
  },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 16 },
  making: { ...StyleSheet.absoluteFill, backgroundColor: colors.glass },
  messageTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 15, textAlign: 'center' },
  percent: { color: colors.text, fontFamily: fonts.extraBold, fontSize: 38 },
  track: { alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  hint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, textAlign: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 6 },
  editor: { flex: 1 },
  tabs: { flexDirection: 'row', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  tab: { flex: 1, minHeight: 44, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabSelected: { borderBottomColor: colors.accent },
  tabText: { color: colors.muted, fontFamily: fonts.bold, fontSize: 15 },
  panel: { padding: 16, gap: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  question: { color: colors.text, fontFamily: fonts.extraBold, fontSize: 20 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 10 },
  sourceCompact: { backgroundColor: 'transparent', paddingHorizontal: 16, paddingVertical: 2 },
  change: { minHeight: 44, justifyContent: 'center' },
  changeText: { color: colors.accentSoft, fontFamily: fonts.bold, fontSize: 15 },
  presets: { flexDirection: 'row', gap: 10 },
  preset: { flex: 1, borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: colors.line, backgroundColor: colors.surface },
  presetSelected: { borderColor: colors.cream },
  presetBody: { padding: 10, gap: 2 },
  presetName: { color: colors.text, fontFamily: fonts.bold, fontSize: 15 },
  presetHint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12 },
  fieldLabel: { color: colors.text, fontFamily: fonts.bold, fontSize: 14, marginBottom: 8 },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'transparent', padding: 4 },
  swatchFill: { flex: 1, borderRadius: 18 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleLabel: { color: colors.text, fontFamily: fonts.bold, fontSize: 14 },
  toggleHint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12, marginTop: 2 },
  input: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.semiBold,
    fontSize: 16,
    paddingHorizontal: 14,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  story: { width: '100%', minHeight: 50 },
  action: { flex: 1, minHeight: 44 },
});
