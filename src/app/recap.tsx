import { useTypeface } from '@shopify/react-native-skia';
import { useKeepAwake } from 'expo-keep-awake';
import * as MediaLibrary from 'expo-media-library';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Chip } from '@/components/ui';
import { getRecapMap, saveRecapMap } from '@/lib/db';
import { useI18n } from '@/lib/i18n';
import { openInstagramStory } from '@/lib/instagramStory';
import type { RecapPeriod } from '@/lib/recap';
import { clearRecapVideos, createRecapVideo, type RecapVideo } from '@/lib/recapVideo';
import { colors, fonts } from '@/theme';

/** 시험용. 만드는 데 걸린 시간과 파일 크기를 화면에 적는다. */
const SHOW_TIMING = process.env.EXPO_PUBLIC_RECAP_TIMING === '1';

const PERIODS: RecapPeriod[] = ['lastMonth', 'thisMonth'];

type Result = { video: RecapVideo | null } | 'failed';

export default function Recap() {
  const i18n = useI18n();
  const { t } = i18n;
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ period?: string }>();
  const [period, setPeriod] = useState<RecapPeriod>(params.period === 'thisMonth' ? 'thisMonth' : 'lastMonth');
  const typeface = useTypeface(require('pretendard/dist/public/static/Pretendard-ExtraBold.otf'));
  const [withMap, setWithMap] = useState(getRecapMap);
  // 기간과 지도를 오가도 다시 만들지 않는다
  const [results, setResults] = useState<Partial<Record<string, Result>>>({});
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(AppState.currentState !== 'background');
  const [busy, setBusy] = useState(false);
  const [storyFallback, setStoryFallback] = useState(false);
  useKeepAwake();

  const key = `${period}-${withMap ? 'map' : 'grid'}`;
  const result = results[key];
  const video = result && result !== 'failed' ? result.video : null;
  const making = !result;

  // 앱이 뒤로 가면 그래픽을 쓸 수 없어 멈추고, 돌아오면 처음부터 다시 만든다
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') setVisible(false);
      if (state === 'active') setVisible(true);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => clearRecapVideos(), []);

  useEffect(() => {
    if (!typeface || !visible || !making) return;
    const controller = new AbortController();
    const finish = (r: Result) => {
      if (!controller.signal.aborted) setResults((all) => ({ ...all, [key]: r }));
    };
    createRecapVideo({
      period,
      withMap,
      i18n,
      typeface,
      signal: controller.signal,
      onProgress: (p) => {
        if (!controller.signal.aborted) setProgress(p);
      },
    })
      .then((made) => finish({ video: made }))
      .catch((e) => {
        if (controller.signal.aborted) return;
        console.warn(e);
        finish('failed');
      });
    return () => {
      controller.abort();
      setProgress(0);
    };
  }, [typeface, visible, making, period, withMap, key, i18n]);

  const choose = (next: RecapPeriod) => {
    setPeriod(next);
    setStoryFallback(false);
  };

  const toggleMap = (on: boolean) => {
    setWithMap(on);
    setStoryFallback(false);
    saveRecapMap(on);
  };

  const retry = () => setResults((all) => ({ ...all, [key]: undefined }));

  const run = async (action: (uri: string) => Promise<void>) => {
    if (!video) return;
    setBusy(true);
    setStoryFallback(false);
    try {
      await action(video.uri);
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

  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom + 12 }}>
      <View style={styles.periods}>
        {PERIODS.map((p) => (
          <Chip key={p} label={t(`recap.${p}`)} selected={p === period} onPress={() => choose(p)} />
        ))}
        <View style={styles.map}>
          <Text style={styles.mapLabel}>{t('recap.map')}</Text>
          <Switch
            value={withMap}
            onValueChange={toggleMap}
            disabled={busy}
            accessibilityLabel={t('recap.map')}
            trackColor={{ true: colors.accent, false: colors.surface }}
            thumbColor={colors.text}
          />
        </View>
      </View>

      <View style={styles.stage}>
        <View style={styles.frame}>
          {video ? (
            <Player key={video.uri} uri={video.uri} label={t('recap.replay')} />
          ) : result === 'failed' ? (
            <View style={styles.message}>
              <Text style={styles.messageTitle}>{t('recap.failed')}</Text>
              <Button label={t('recap.retry')} variant="secondary" onPress={retry} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : result ? (
            <View style={styles.message}>
              <Text style={styles.messageTitle}>{t('recap.empty')}</Text>
            </View>
          ) : (
            <View
              style={styles.message}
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
          )}
        </View>
      </View>

      {SHOW_TIMING && video && (
        <Text style={styles.hint}>
          {(video.ms / 1000).toFixed(1)}s · {(video.bytes / 1e6).toFixed(1)}MB
        </Text>
      )}
      {video?.mapFailed && (
        <View style={styles.notice}>
          <Text style={styles.hint}>{t('recap.mapFailed')}</Text>
          <Chip label={t('recap.retry')} selected={false} onPress={retry} />
        </View>
      )}
      {storyFallback && <Text style={styles.hint}>{t('share.storyFallback')}</Text>}
      <View style={styles.actions}>
        <Button label={t('share.story')} onPress={story} disabled={!video || busy} style={styles.story} />
        <Button label={t('share.save')} variant="secondary" onPress={save} disabled={!video || busy} style={styles.action} />
        <Button
          label={t('share.share')}
          variant="secondary"
          onPress={() => run(openShareMenu)}
          disabled={!video || busy}
          style={styles.action}
        />
      </View>
    </View>
  );
}

/** 한 번 재생하고 마지막 포스터에서 멈춘다. 누르면 처음부터 다시 본다. */
function Player({ uri, label }: { uri: string; label: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.muted = true;
    p.play();
  });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={StyleSheet.absoluteFill} onPress={() => player.replay()}>
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" allowsVideoFrameAnalysis={false} pointerEvents="none" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  periods: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  map: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  mapLabel: { color: colors.text, fontFamily: fonts.semiBold, fontSize: 15 },
  notice: { alignItems: 'center', gap: 6 },
  stage: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  frame: {
    height: '100%',
    aspectRatio: 9 / 16,
    maxWidth: '88%',
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.line,
  },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  messageTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16, textAlign: 'center' },
  percent: { color: colors.text, fontFamily: fonts.extraBold, fontSize: 44 },
  track: { alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: colors.surface, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  hint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, textAlign: 'center', paddingHorizontal: 16, paddingTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  story: { width: '100%', minHeight: 50 },
  action: { flex: 1, minHeight: 44 },
});
