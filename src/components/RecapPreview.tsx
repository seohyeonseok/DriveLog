import { Canvas, Picture, Skia, type SkPicture } from '@shopify/react-native-skia';
import { useImperativeHandle, useMemo, type Ref } from 'react';
import { PixelRatio } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { FPS } from '@/lib/recapCamera';
import { createDrawer, type RecapScene } from '@/lib/recapScene';

export type RecapPreviewHandle = {
  /** 그 시각(초)으로 옮긴다 */
  seek: (seconds: number, playing: boolean) => void;
  setPlaying: (playing: boolean) => void;
  /** 끝까지 재생해 멈춰 있는지 */
  ended: () => boolean;
};

const blank = () => {
  const recorder = Skia.PictureRecorder();
  recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
  return recorder.finishRecordingAsPicture();
};

/** 영상으로 저장하지 않고 화면에 바로 그리는 미리보기. 꾸미기를 바꾸면 보던 자리에서 바로 달라진다. */
export function RecapPreview({
  ref,
  scene,
  width,
  height,
  onPlaying,
  onMeasure,
}: {
  ref: Ref<RecapPreviewHandle>;
  scene: RecapScene;
  width: number;
  height: number;
  onPlaying: (playing: boolean) => void;
  /** 시험용. 끝까지 재생하면 1초에 그린 장면 수와 한 장면을 그린 평균 시간(ms)을 알린다. */
  onMeasure?: (fps: number, drawMs: number) => void;
}) {
  const empty = useMemo(() => blank(), []);
  const picture = useSharedValue<SkPicture>(empty);
  const clock = useSharedValue(0);
  const running = useSharedValue(true);
  const drawn = useSharedValue('');
  const measured = useSharedValue({ frames: 0, elapsed: 0, drawMs: 0 });
  const draw = useMemo(() => createDrawer(scene, PixelRatio.get()), [scene]);
  const { id, seconds } = scene;

  useFrameCallback(({ timeSincePreviousFrame }) => {
    const m = measured.get();
    if (running.get()) {
      if (onMeasure) measured.set({ ...m, elapsed: m.elapsed + (timeSincePreviousFrame ?? 0) });
      // 잠깐 멈췄다 와도 건너뛰지 않게 한다
      const next = clock.get() + Math.min(timeSincePreviousFrame ?? 0, 100) / 1000;
      clock.set(Math.min(next, seconds));
      if (next >= seconds) {
        running.set(false);
        scheduleOnRN(onPlaying, false);
        if (onMeasure && m.elapsed > 0) scheduleOnRN(onMeasure, (m.frames * 1000) / m.elapsed, m.drawMs / m.frames);
        measured.set({ frames: 0, elapsed: 0, drawMs: 0 });
      }
    }
    const frame = Math.round(clock.get() * FPS);
    const key = `${id}|${frame}|${width}`;
    if (key === drawn.get()) return;
    drawn.set(key);
    const began = performance.now();
    const recorder = Skia.PictureRecorder();
    draw(recorder.beginRecording(Skia.XYWHRect(0, 0, width, height)), frame / FPS, width, height);
    picture.set(recorder.finishRecordingAsPicture());
    if (onMeasure && running.get()) {
      const now = measured.get();
      measured.set({ ...now, frames: now.frames + 1, drawMs: now.drawMs + performance.now() - began });
    }
  });

  useImperativeHandle(
    ref,
    () => ({
      seek: (at, playing) => {
        clock.set(Math.min(at, seconds));
        running.set(playing);
        onPlaying(playing);
      },
      setPlaying: (playing) => {
        running.set(playing);
        onPlaying(playing);
      },
      ended: () => clock.get() >= seconds,
    }),
    [clock, running, seconds, onPlaying]
  );

  return (
    <Canvas style={{ width, height }}>
      <Picture picture={picture} />
    </Canvas>
  );
}
