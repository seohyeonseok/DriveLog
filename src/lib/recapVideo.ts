/** 꾸민 리캡을 mp4로 저장한다. 그리기는 recapScene.ts에 있다. */
import { exportVideoComposition, getValidEncoderConfigurations, type FrameDrawer } from '@azzapp/react-native-skia-video';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { FPS } from './recapCamera';
import { createDrawer, HEIGHT, WIDTH, type RecapDrawer, type RecapScene } from './recapScene';

const BIT_RATE = 6_000_000;

const recapDir = () => new Directory(Paths.cache, 'recap');

/** 만들어 둔 영상을 지운다. 앨범에 저장한 영상은 그대로 남는다. */
export function clearRecapVideos() {
  try {
    const dir = recapDir();
    if (dir.exists) dir.delete();
  } catch (e) {
    console.warn(e);
  }
}

export type RecapVideo = { uri: string; /** 만드는 데 걸린 시간 */ ms: number; bytes: number };

const frameDrawer = (draw: RecapDrawer): FrameDrawer => {
  return ({ canvas, currentTime, width, height }) => {
    'worklet';
    draw(canvas, currentTime, width, height);
  };
};

/** 장면을 영상으로 만든다. 취소하면 던진다. */
export async function createRecapVideo(
  scene: RecapScene,
  signal: AbortSignal,
  /** 0~1 */
  onProgress: (progress: number) => void
): Promise<RecapVideo> {
  const began = Date.now();
  // 기기가 지원하지 않는 크기면 비율을 지키며 작은 크기로 바꿔 준다
  const config =
    (Platform.OS === 'android' && getValidEncoderConfigurations(WIDTH, HEIGHT, FPS, BIT_RATE)?.[0]) ||
    { width: WIDTH, height: HEIGHT, frameRate: FPS, bitRate: BIT_RATE, encoderName: undefined };

  const dir = recapDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, `recap-${began}.mp4`);
  await exportVideoComposition({
    videoComposition: { duration: scene.seconds, items: [] },
    drawFrame: frameDrawer(createDrawer(scene, 1)),
    outPath: decodeURIComponent(file.uri.replace(/^file:\/\//, '')),
    width: config.width,
    height: config.height,
    frameRate: config.frameRate,
    bitRate: config.bitRate,
    encoderName: config.encoderName,
    abortSignal: signal,
    onProgress: ({ framesCompleted, nbFrames }) => onProgress(framesCompleted / nbFrames),
  });
  return { uri: file.uri, ms: Date.now() - began, bytes: file.size };
}
