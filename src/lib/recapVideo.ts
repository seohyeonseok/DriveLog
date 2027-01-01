/**
 * 월간 리캡 영상을 그리고 mp4로 저장한다. 무엇을 언제 그릴지는 recap.ts가 정한다.
 * drawFrame은 화면과 다른 스레드에서 프레임마다 실행된다.
 */
import { exportVideoComposition, getValidEncoderConfigurations, type FrameDrawer } from '@azzapp/react-native-skia-video';
import {
  BlurStyle,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkPath,
  type SkSurface,
  type SkTypeface,
} from '@shopify/react-native-skia';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { colors, SPEED_RAMP } from '@/theme';

import { getDriveTrack, listDrives, type Drive } from './db';
import { formatDuration } from './format';
import type { Localized } from './i18n';
import {
  cleanPoints,
  distanceAt,
  driveAt,
  FADE_STEPS,
  fitView,
  inRange,
  periodRange,
  planRecap,
  projector,
  SCENE,
  toTrack,
  VisitedRoads,
  type RecapPeriod,
  type RecapPlan,
  type XYPoint,
} from './recap';

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const BIT_RATE = 6_000_000;

/** 경로가 들어가는 자리. 위아래는 글자와 인스타그램 버튼 자리로 비운다. */
const MAP = { x: 90, y: 440, width: 900, height: 820 };
const LEFT = 90;
const RIGHT = WIDTH - 90;

const ZOOM_SECONDS = 0.8;

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;

/** 흐려지는 경로가 섞여 드는 색. 가운데 빛 번짐을 더한 배경색이다. */
const FADE_TO = rgb('#1E1622');
const ROUTE = rgb(colors.accent);
const FRESH = rgb(SPEED_RAMP[4]);

// ── 기록 읽기 ───────────────────────────────────────────

/** 긴 계산 사이에 화면이 멈추지 않게 쉬어 간다 */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const throwIfAborted = (signal: AbortSignal) => {
  if (signal.aborted) throw new Error('recap aborted');
};

const bounds = (route: Drive['route']) => {
  const b = { minLat: Infinity, maxLat: -Infinity, minLon: Infinity, maxLon: -Infinity };
  for (const p of route) {
    b.minLat = Math.min(b.minLat, p.lat);
    b.maxLat = Math.max(b.maxLat, p.lat);
    b.minLon = Math.min(b.minLon, p.lon);
    b.maxLon = Math.max(b.maxLon, p.lon);
  }
  return b;
};

/** 기간의 주행을 읽어 계획을 세운다. 기록이 없으면 null */
async function loadPlan(period: RecapPeriod, now: Date, signal: AbortSignal): Promise<RecapPlan | null> {
  const all = listDrives();
  const range = periodRange(period, now);
  const drives = inRange(all, range).filter((d) => d.route.length > 1);
  if (drives.length === 0) return null;

  const area = bounds(drives.flatMap((d) => d.route));
  const project = projector({ lat: (area.minLat + area.maxLat) / 2, lon: (area.minLon + area.maxLon) / 2 });

  const earlier = all.filter((d) => d.startedAt < range.start);
  const visited = earlier.length > 0 ? new VisitedRoads() : null;
  // 이번 기간에 달린 지역과 겹치는 예전 주행만 읽는다 (0.01도는 약 1km)
  const overlaps = (d: Drive) => {
    const b = bounds(d.route);
    const m = 0.01;
    return b.minLat <= area.maxLat + m && b.maxLat >= area.minLat - m && b.minLon <= area.maxLon + m && b.maxLon >= area.minLon - m;
  };
  for (const d of earlier.filter(overlaps)) {
    visited?.add(toTrack(cleanPoints(getDriveTrack(d.id)).map(project), 10));
    await breathe();
    throwIfAborted(signal);
  }

  const withPoints = [];
  for (const d of drives) {
    withPoints.push({ startedAt: d.startedAt, distanceM: d.distanceM, movingMs: d.movingMs, points: cleanPoints(getDriveTrack(d.id)) });
    await breathe();
    throwIfAborted(signal);
  }
  return planRecap(withPoints, project, visited);
}

// ── 장면 ──────────────────────────────────────────────

const toPath = (points: XYPoint[]): SkPath => {
  const b = Skia.PathBuilder.Make();
  points.forEach((p, i) => (i === 0 ? b.moveTo(p.x, p.y) : b.lineTo(p.x, p.y)));
  return b.detach();
};

function background() {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, WIDTH, HEIGHT));
  const paint = Skia.Paint();
  paint.setColor(Skia.Color(colors.bg));
  canvas.drawPaint(paint);

  // 가운데에서 번지는 은은한 빛
  const center = { x: WIDTH / 2, y: MAP.y + MAP.height / 2 };
  paint.setShader(
    Skia.Shader.MakeRadialGradient(center, 900, [Skia.Color('#33202F'), Skia.Color(colors.bg)], null, TileMode.Clamp)
  );
  canvas.drawPaint(paint);

  const grid = Skia.Paint();
  grid.setColor(Skia.Color('rgba(255, 232, 204, 0.045)'));
  grid.setStrokeWidth(2);
  for (let x = LEFT; x <= WIDTH; x += 90) canvas.drawLine(x, 0, x, HEIGHT, grid);
  for (let y = 80; y <= HEIGHT; y += 90) canvas.drawLine(0, y, WIDTH, y, grid);
  return recorder.finishRecordingAsPicture();
}

function buildScene(plan: RecapPlan, period: RecapPeriod, now: Date, { t, fmt }: Localized, typeface: SkTypeface) {
  const font = (size: number) => Skia.Font(typeface, size);
  const fonts = { title: font(116), heading: font(64), number: font(168), unit: font(68), label: font(46), stat: font(64), small: font(36) };
  const number = (m: number) => {
    const { value, unit } = fmt.distance(m);
    return { value, unit, unitX: LEFT + fonts.number.getTextWidth(value) + 18 };
  };

  const frames = SCENE.draw * FPS;
  const longest = plan.longest === null ? null : plan.drives[plan.longest];
  return {
    plan: { seconds: plan.seconds, zoomAt: plan.zoomAt, longest: plan.longest },
    background: background(),
    fonts,
    from: fitView(plan.startBox, MAP.width, MAP.height),
    to: fitView(plan.fullBox, MAP.width, MAP.height),
    drives: plan.drives.map((d) => ({
      start: d.start,
      end: d.end,
      length: d.length,
      pieces: d.pieces.map((p) => ({
        from: p.from,
        to: p.to,
        level: p.level / FADE_STEPS,
        fresh: p.fresh,
        path: toPath(p.points),
        points: p.points,
      })),
    })),
    month: fmt.monthYear(periodRange(period, now).start),
    title: t('recap.myDrives'),
    brandWidth: fonts.label.getTextWidth('DriveLog'),
    driveWidth: fonts.label.getTextWidth('Drive'),
    // 숫자·날짜 표시는 화면 쪽에서만 만들 수 있어 프레임마다의 글자를 미리 만든다
    counter: Array.from({ length: frames + 1 }, (_, i) => {
      const at = i / FPS;
      return { ...number(distanceAt(plan.drives, at)), date: fmt.monthDay(plan.drives[driveAt(plan.drives, at)].startedAt) };
    }),
    highlight: longest && { ...number(longest.distanceM), label: t('recap.longest'), date: fmt.monthDay(longest.startedAt) },
    total: number(plan.totals.distanceM),
    stats: [
      { label: t('metric.driveCount'), value: fmt.decimal(plan.totals.count, 0) },
      { label: t('metric.drivingTime'), value: formatDuration(plan.totals.movingMs) },
    ],
  };
}

type Scene = ReturnType<typeof buildScene>;

/** 이미 그린 경로를 담아 두는 그림. 영상을 만드는 스레드에만 있고, 다음 영상도 같은 표면을 다시 쓴다. */
type LayerCache = { surface: SkSurface; width: number; height: number; key: string; image: SkImage | null };

function createDrawer(scene: Scene, scale: number, sceneId: number): FrameDrawer {
  const stroke = Skia.Paint();
  stroke.setStyle(PaintStyle.Stroke);
  stroke.setStrokeCap(StrokeCap.Round);
  stroke.setStrokeJoin(StrokeJoin.Round);
  stroke.setAntiAlias(true);
  const blur = stroke.copy();
  const text = Skia.Paint();
  text.setAntiAlias(true);
  const TEXT = rgb(colors.text);
  const MUTED = rgb(colors.muted);
  const SOFT = rgb(colors.accentSoft);
  const { from, to, plan, drives, fonts } = scene;
  const drawStart = SCENE.title;
  const drawEnd = drawStart + SCENE.draw;
  const outroStart = plan.seconds - SCENE.outro;

  return ({ canvas, currentTime, width, height }) => {
    'worklet';
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const ease = (v: number) => {
      const c = clamp(v);
      return c * c * (3 - 2 * c);
    };
    const color = (c: number[], alpha = 1) => Float32Array.of(c[0], c[1], c[2], alpha);
    const mix = (a: number[], b: number[], f: number) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    const write = (s: string, x: number, y: number, font: typeof fonts.title, c: number[], alpha: number) => {
      if (alpha <= 0) return;
      text.setColor(color(c, alpha));
      canvas.drawText(s, x, y, text, font);
    };

    canvas.save();
    canvas.scale(scale, scale);
    canvas.drawPicture(scene.background);

    const t = currentTime - drawStart;
    const inHighlight = plan.longest !== null ? ease((currentTime - drawEnd) / 0.4) : 0;
    const inOutro = ease((currentTime - outroStart) / 0.4);
    // 글자는 겹쳐 보이지 않게 앞 장면이 사라진 뒤에 다음 장면이 나온다
    const leave = (at: number) => 1 - ease((currentTime - at) / 0.18);
    const enter = (at: number) => ease((currentTime - at - 0.18) / 0.22);

    if (t >= 0) {
      // 줌아웃은 한 지점을 기준으로 멀어지게, 화면에 담기는 길이를 고르게 늘린다
      const z = plan.zoomAt === null ? 1 : ease((t - plan.zoomAt) / ZOOM_SECONDS);
      const s = 1 / (1 / from.scale + (1 / to.scale - 1 / from.scale) * z);
      const cx = from.cx + (to.cx - from.cx) * z;
      const cy = from.cy + (to.cy - from.cy) * z;
      const aim = (target: SkCanvas) => {
        target.translate(MAP.x + MAP.width / 2, MAP.y + MAP.height / 2);
        target.scale(s, s);
        target.translate(-cx, -cy);
      };

      type Layer = { drive: (typeof drives)[number]; strength: number; freshStrength: number };
      const settled: Layer[] = [];
      const settling: Layer[] = [];
      let active = -1;
      for (let i = 0; i < drives.length; i++) {
        const d = drives[i];
        if (d.start > t) break;
        if (t < d.end) {
          active = i;
          continue;
        }
        // 막 그린 경로는 밝게 남았다가 옅어진다
        const just = 1 - clamp((t - d.end) / 0.5);
        let strength = 0.45 + 0.55 * just;
        let freshStrength = 0.85 + 0.15 * just;
        if (plan.longest !== null) {
          const target = i === plan.longest ? 1 : 0.18;
          strength += (target - strength) * inHighlight;
          freshStrength += (target - freshStrength) * inHighlight;
        }
        strength += (0.85 - strength) * inOutro;
        freshStrength += (1 - freshStrength) * inOutro;
        (just > 0 ? settling : settled).push({ drive: d, strength, freshStrength });
      }

      const pass = (target: SkCanvas, layers: Layer[], width: number, share: number, fresh: boolean) => {
        stroke.setStrokeWidth(width / s);
        for (let step = 1; step <= FADE_STEPS; step++) {
          const level = step / FADE_STEPS;
          for (const l of layers) {
            const c = mix(FADE_TO, fresh ? FRESH : ROUTE, (fresh ? l.freshStrength : l.strength) * level * share);
            stroke.setColor(color(c));
            for (const p of l.drive.pieces) {
              if (p.fresh === fresh && Math.abs(p.level - level) < 1e-6) target.drawPath(p.path, stroke);
            }
          }
        }
      };
      // 겹치는 길이 쌓여 밝아지지 않게 불투명한 색으로, 어두운 것부터 그린다
      const drawRoutes = (target: SkCanvas, layers: Layer[]) => {
        layers.sort((a, b) => a.strength - b.strength);
        pass(target, layers, 22, 0.16, false);
        pass(target, layers, 22, 0.2, true);
        pass(target, layers, 7, 1, false);
        pass(target, layers, 7, 1, true);
      };

      // 밝기와 화면 범위가 그대로면 지난 프레임에 그려 둔 그림을 다시 쓴다. 주행이 많은 달에 크게 빨라진다.
      if (settled.length > 0) {
        const store = globalThis as unknown as { __driveLogRecapLayer?: LayerCache };
        let cache = store.__driveLogRecapLayer;
        if (!cache || cache.width !== width || cache.height !== height) {
          const surface = Skia.Surface.MakeOffscreen(width, height);
          if (!surface) throw new Error('recap layer surface');
          cache = { surface, width, height, key: '', image: null };
          store.__driveLogRecapLayer = cache;
        }
        const key = [sceneId, settled.length, z, inHighlight, inOutro].join('|');
        if (cache.key !== key || !cache.image) {
          cache.image?.dispose();
          const layer = cache.surface.getCanvas();
          layer.clear(Float32Array.of(0, 0, 0, 0));
          layer.save();
          layer.scale(scale, scale);
          aim(layer);
          drawRoutes(layer, settled);
          layer.restore();
          cache.surface.flush();
          cache.image = cache.surface.makeImageSnapshot();
          cache.key = key;
        }
        canvas.save();
        canvas.scale(1 / scale, 1 / scale);
        canvas.drawImage(cache.image, 0, 0);
        canvas.restore();
      }
      canvas.save();
      aim(canvas);
      drawRoutes(canvas, settling);

      // 지금 그리는 주행. 강조할 때는 가장 긴 주행이 이 자리를 쓴다.
      const head = active >= 0 ? drives[active] : inHighlight > 0 && plan.longest !== null ? drives[plan.longest] : null;
      if (head) {
        const reached = active >= 0 ? (head.length * (t - head.start)) / (head.end - head.start) : head.length;
        const shown = active >= 0 ? 1 : inHighlight * (1 - inOutro);
        blur.setStrokeWidth(20 / s);
        blur.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 14 / s, true));
        for (const glow of [true, false]) {
          const paint = glow ? blur : stroke;
          if (!glow) stroke.setStrokeWidth(9 / s);
          for (const p of head.pieces) {
            if (p.from >= reached) break;
            let path = p.path;
            if (p.to > reached) {
              // 그리는 중인 조각은 지금까지 온 만큼만
              const b = Skia.PathBuilder.Make();
              let left = reached - p.from;
              for (let k = 0; k < p.points.length; k++) {
                const q = p.points[k];
                if (k === 0) {
                  b.moveTo(q.x, q.y);
                  continue;
                }
                const o = p.points[k - 1];
                const len = Math.hypot(q.x - o.x, q.y - o.y);
                if (len >= left) {
                  const f = len > 0 ? left / len : 0;
                  b.lineTo(o.x + (q.x - o.x) * f, o.y + (q.y - o.y) * f);
                  break;
                }
                b.lineTo(q.x, q.y);
                left -= len;
              }
              path = b.detach();
            }
            // 빛 위에 어두운 끝점이 찍히지 않게, 여기서는 색 대신 투명도로 흐린다
            paint.setColor(color(p.fresh ? FRESH : ROUTE, (glow ? 0.55 * p.level : 1) * p.level * shown));
            canvas.drawPath(path, paint);
          }
        }
      }
      canvas.restore();
    }

    // 제목
    const title = ease(currentTime / 0.6) * (1 - ease((currentTime - drawStart + 0.4) / 0.4));
    write(scene.month, LEFT, 930, fonts.title, TEXT, title);
    write(scene.title, LEFT, 1030, fonts.heading, SOFT, title);

    // 그리는 동안의 달, 날짜, 누적 거리
    const drawing = ease(t / 0.4);
    write(scene.month, LEFT, 340, fonts.label, MUTED, drawing * leave(outroStart));
    const counting = drawing * leave(drawEnd);
    if (counting > 0) {
      const c = scene.counter[Math.min(scene.counter.length - 1, Math.max(0, Math.round(t * FPS)))];
      write(c.date, LEFT, 1380, fonts.label, SOFT, counting);
      write(c.value, LEFT, 1540, fonts.number, TEXT, counting);
      write(c.unit, c.unitX, 1540, fonts.unit, TEXT, counting);
    }

    // 가장 길었던 드라이브
    const h = scene.highlight;
    if (h) {
      const shown = enter(drawEnd) * leave(outroStart);
      write(h.label, LEFT, 1380, fonts.label, SOFT, shown);
      write(h.value, LEFT, 1540, fonts.number, TEXT, shown);
      write(h.unit, h.unitX, 1540, fonts.unit, TEXT, shown);
      write(h.date, LEFT, 1606, fonts.small, MUTED, shown);
    }

    // 마지막 포스터. 0.4초 뒤부터 멈춰 있어 그대로 정지 화면이 된다.
    const poster = enter(outroStart);
    if (poster > 0) {
      write(scene.month, LEFT, 320, fonts.heading, TEXT, poster);
      write(scene.title, LEFT, 384, fonts.small, SOFT, poster);
      const brandX = RIGHT - scene.brandWidth;
      write('Drive', brandX, 320, fonts.label, TEXT, poster);
      write('Log', brandX + scene.driveWidth, 320, fonts.label, ROUTE, poster);
      write(scene.total.value, LEFT, 1440, fonts.number, TEXT, poster);
      write(scene.total.unit, scene.total.unitX, 1440, fonts.unit, TEXT, poster);
      for (let i = 0; i < scene.stats.length; i++) {
        write(scene.stats[i].label, LEFT + i * 300, 1520, fonts.small, MUTED, poster);
        write(scene.stats[i].value, LEFT + i * 300, 1592, fonts.stat, TEXT, poster);
      }
    }
    canvas.restore();
  };
}

// ── 저장 ──────────────────────────────────────────────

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

/** 기간의 영상을 만든다. 기록이 없으면 null. 취소하면 던진다. */
export async function createRecapVideo({
  period,
  i18n,
  typeface,
  signal,
  onProgress,
}: {
  period: RecapPeriod;
  i18n: Localized;
  typeface: SkTypeface;
  signal: AbortSignal;
  /** 0~1 */
  onProgress: (progress: number) => void;
}): Promise<RecapVideo | null> {
  const began = Date.now();
  const now = new Date();
  const plan = await loadPlan(period, now, signal);
  if (!plan) return null;
  const scene = buildScene(plan, period, now, i18n, typeface);
  await breathe();
  throwIfAborted(signal);

  // 기기가 지원하지 않는 크기면 비율을 지키며 작은 크기로 바꿔 준다
  const config =
    (Platform.OS === 'android' && getValidEncoderConfigurations(WIDTH, HEIGHT, FPS, BIT_RATE)?.[0]) ||
    { width: WIDTH, height: HEIGHT, frameRate: FPS, bitRate: BIT_RATE, encoderName: undefined };

  const dir = recapDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new File(dir, `recap-${period}-${began}.mp4`);
  await exportVideoComposition({
    videoComposition: { duration: plan.seconds, items: [] },
    drawFrame: createDrawer(scene, config.width / WIDTH, began),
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
