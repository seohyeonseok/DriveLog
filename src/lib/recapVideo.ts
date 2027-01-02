/**
 * 월간 리캡 영상을 그리고 mp4로 저장한다. 무엇을 언제 그릴지는 recap.ts가 정한다.
 * drawFrame은 화면과 다른 스레드에서 프레임마다 실행된다.
 */
import { exportVideoComposition, getValidEncoderConfigurations, type FrameDrawer } from '@azzapp/react-native-skia-video';
import {
  BlendMode,
  BlurStyle,
  FilterMode,
  MipmapMode,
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
  inRange,
  periodRange,
  planRecap,
  SCENE,
  toTrack,
  VisitedRoads,
  type RecapPeriod,
  type RecapPlan,
} from './recap';
import { FPS, STAGE as MAP, type Shot, type XYPoint } from './recapCamera';
import {
  idealZoom,
  MAP_CREDIT,
  mapProjector,
  pickLabels,
  planMap,
  readTile,
  ROADS,
  TILE_UNITS,
  tileBox,
  tilesFor,
  type Road,
  type TileShapes,
  type World,
} from './recapMap';
import { loadTiles } from './recapTiles';

const WIDTH = 1080;
const HEIGHT = 1920;
const BIT_RATE = 6_000_000;

const LEFT = 90;
const RIGHT = WIDTH - 90;

/** 거리 숫자를 바꾸는 간격(프레임) */
const COUNT_FRAMES = 3;

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;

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
async function loadPlan(period: RecapPeriod, now: Date, signal: AbortSignal): Promise<{ plan: RecapPlan; world: World } | null> {
  const all = listDrives();
  const range = periodRange(period, now);
  const drives = inRange(all, range).filter((d) => d.route.length > 1);
  if (drives.length === 0) return null;

  const area = bounds(drives.flatMap((d) => d.route));
  const { project, world } = mapProjector({ lat: (area.minLat + area.maxLat) / 2, lon: (area.minLon + area.maxLon) / 2 });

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
  const plan = planRecap(withPoints, project, visited);
  return plan && { plan, world };
}

// ── 장면 ──────────────────────────────────────────────

const toPath = (points: XYPoint[]): SkPath => {
  const b = Skia.PathBuilder.Make();
  points.forEach((p, i) => (i === 0 ? b.moveTo(p.x, p.y) : b.lineTo(p.x, p.y)));
  return b.detach();
};

/** 멀리서 볼 때 쓰는 성긴 경로의 점 간격(m). 화면에서 1픽셀 남짓이 되는 것을 골라 그린다. */
const COARSE_M = [0, 30, 120, 480];

const thin = (points: XYPoint[], step: number) => {
  let last = points[0];
  return points.filter((p, i) => {
    if (i > 0 && i < points.length - 1 && Math.hypot(p.x - last.x, p.y - last.y) < step) return false;
    last = p;
    return true;
  });
};

const toShape = (lines: XYPoint[][]): SkPath => {
  const b = Skia.PathBuilder.Make();
  for (const line of lines) line.forEach((p, i) => (i === 0 ? b.moveTo(p.x, p.y) : b.lineTo(p.x, p.y)));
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

/** 타일을 그려 두는 그림의 한 변(픽셀) */
const TILE_RASTER = 1024;
const MAP_COLORS = { land: '#1A151F', water: '#10192B', green: '#1A1D20' };
const ROAD_COLORS: Record<Road, string> = {
  minor: 'rgba(255, 232, 204, 0.07)',
  tertiary: 'rgba(255, 232, 204, 0.09)',
  secondary: 'rgba(255, 232, 204, 0.11)',
  primary: 'rgba(255, 232, 204, 0.14)',
  trunk: 'rgba(255, 232, 204, 0.17)',
  motorway: 'rgba(255, 220, 190, 0.22)',
};
/** 도로 굵기. 멀리서 볼수록 큰길만 가늘게 남긴다. 0이면 그리지 않는다. */
const roadWidths = (z: number): Record<Road, number> =>
  z <= 7
    ? { minor: 0, tertiary: 0, secondary: 0, primary: 1.5, trunk: 2.5, motorway: 3.5 }
    : z <= 10
      ? { minor: 0, tertiary: 0, secondary: 1.5, primary: 2.5, trunk: 3.5, motorway: 4.5 }
      : z <= 12
        ? { minor: 1.5, tertiary: 2.5, secondary: 3.5, primary: 5, trunk: 6.5, motorway: 7.5 }
        : { minor: 4, tertiary: 6, secondary: 8, primary: 10, trunk: 11, motorway: 12 };

/** 글자가 놓이는 위아래를 누른다. 지도는 어둡게 덮고, 격자 배경에서는 경로만 지워 격자를 그대로 남긴다. */
function shade(eraseOnly: boolean) {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, WIDTH, HEIGHT));
  const paint = Skia.Paint();
  const bg = (alpha: number) => Skia.Color(`rgba(23, 18, 29, ${alpha})`);
  paint.setShader(
    Skia.Shader.MakeLinearGradient(
      { x: 0, y: 0 },
      { x: 0, y: HEIGHT },
      [bg(0.92), bg(0.75), bg(0), bg(0), bg(0.82), bg(0.94)],
      [0, 0.17, MAP.y / HEIGHT, (MAP.y + MAP.height) / HEIGHT, 0.72, 1],
      TileMode.Clamp
    )
  );
  if (eraseOnly) paint.setBlendMode(BlendMode.DstOut);
  canvas.drawPaint(paint);
  return recorder.finishRecordingAsPicture();
}

/** 지도에 쓸 타일을 내려받아 그릴 모양으로 바꾼다 */
async function buildMap(
  { views, shots }: RecapPlan,
  world: World,
  lang: 'ko' | 'en',
  typeface: SkTypeface,
  signal: AbortSignal,
  onLoad: (share: number) => void
) {
  const size = { width: WIDTH, height: HEIGHT };
  const { tiles, frames } = planMap(world, views, size);
  const files = await loadTiles(tiles, signal, onLoad);
  const shapes: TileShapes[] = [];
  const drawn = [];
  for (let i = 0; i < tiles.length; i++) {
    const shape = readTile(files[i]);
    shapes.push(shape);
    const widths = roadWidths(tiles[i].z);
    drawn.push({
      ...tileBox(world, tiles[i]),
      water: toShape(shape.water),
      green: toShape(shape.green),
      roads: ROADS.filter((r) => widths[r] > 0 && shape.roads[r].length > 0).map((r) => ({
        path: toShape(shape.roads[r]),
        width: (widths[r] * TILE_UNITS) / TILE_RASTER,
        color: Skia.Color(ROAD_COLORS[r]),
      })),
    });
    await breathe();
    throwIfAborted(signal);
  }

  const font = Skia.Font(typeface, 36);
  const number = new Map(tiles.map((t, i) => [`${t.z}/${t.x}/${t.y}`, i]));
  const placesOf = (shot: Shot) =>
    tilesFor(world, shot.view, idealZoom(world, shot.view.scale), size).flatMap((t) => {
      const i = number.get(`${t.z}/${t.x}/${t.y}`);
      if (i === undefined) return [];
      const box = tileBox(world, t);
      const k = box.side / TILE_UNITS;
      return shapes[i].places.map((p) => ({ ...p, x: box.x + p.x * k, y: box.y + p.y * k }));
    });
  // 글꼴에 없는 글자(다른 나라 지명)는 네모로 나오므로 뺀다
  const widthOf = (s: string) => font.getTextWidth(s);
  const drawable = (s: string) => font.getGlyphIDs(s).every((id) => id > 0);
  const labels = pickLabels(shots, (s) => placesOf(s).filter((p) => drawable(p[lang])), lang, widthOf).map((l) => ({
    ...l,
    width: widthOf(l.text),
  }));
  return {
    tiles: drawn,
    frames,
    labels,
    font,
    credit: Skia.Font(typeface, 22),
    land: Skia.Color(MAP_COLORS.land),
    water: Skia.Color(MAP_COLORS.water),
    green: Skia.Color(MAP_COLORS.green),
  };
}

type MapScene = Awaited<ReturnType<typeof buildMap>>;

function buildScene(plan: RecapPlan, map: MapScene | null, period: RecapPeriod, now: Date, { t, fmt }: Localized, typeface: SkTypeface) {
  const font = (size: number) => Skia.Font(typeface, size);
  const fonts = { title: font(116), heading: font(64), number: font(168), unit: font(68), label: font(46), stat: font(64), small: font(36) };
  const number = (m: number) => {
    const { value, unit } = fmt.distance(m);
    return { value, unit, unitX: LEFT + fonts.number.getTextWidth(value) + 18 };
  };

  // 숫자가 바뀔 때 글자와 단위가 좌우로 튀지 않게 모든 숫자에 같은 폭을 준다
  const digit = Math.max(...[...'0123456789'].map((c) => fonts.number.getTextWidth(c)));
  const counted = (m: number) => {
    const { value, unit } = fmt.distance(m);
    let x = LEFT;
    const chars = [...value].map((c) => {
      const isDigit = c >= '0' && c <= '9';
      const own = fonts.number.getTextWidth(c);
      const at = isDigit ? x + (digit - own) / 2 : x;
      x += isDigit ? digit : own;
      return { c, x: at };
    });
    return { chars, unit, unitX: x + 18 };
  };

  const frames = SCENE.draw * FPS;
  const longest = plan.longest === null ? null : plan.drives[plan.longest];
  return {
    plan: { seconds: plan.seconds, longest: plan.longest },
    views: plan.views,
    map,
    background: background(),
    shade: shade(!map),
    fonts,
    drives: plan.drives.map((d) => ({
      start: d.start,
      end: d.end,
      length: d.length,
      pieces: d.pieces.map((p) => ({
        from: p.from,
        to: p.to,
        level: p.level / FADE_STEPS,
        fresh: p.fresh,
        paths: COARSE_M.map((m) => toPath(thin(p.points, m))),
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
      // 매 프레임 바뀌면 잔상이 겹쳐 보여 1초에 10번만 바꾼다. 끝은 정확히 맞춘다.
      const shown = Math.min(SCENE.draw, Math.ceil(i / COUNT_FRAMES) * COUNT_FRAMES / FPS);
      return { ...counted(distanceAt(plan.drives, shown)), date: fmt.monthDay(plan.drives[driveAt(plan.drives, at)].startedAt) };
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

/** 그려 둔 지도 타일. 화면에서 벗어나면 지워 메모리를 아낀다. */
type TileCache = { surface: SkSurface; scene: number; images: Record<number, SkImage> };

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
  // 경로 위에서도 지명이 읽히게 두르는 어두운 테두리
  const halo = stroke.copy();
  halo.setStrokeWidth(9);
  const BG = rgb(colors.bg);
  const TEXT = rgb(colors.text);
  const MUTED = rgb(colors.muted);
  const SOFT = rgb(colors.accentSoft);
  const { plan, drives, fonts, views, map } = scene;
  const tilePaint = Skia.Paint();
  const fill = Skia.Paint();
  fill.setAntiAlias(true);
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
    const write = (s: string, x: number, y: number, font: typeof fonts.title, c: number[], alpha: number) => {
      if (alpha <= 0) return;
      text.setColor(color(c, alpha));
      canvas.drawText(s, x, y, text, font);
    };

    canvas.save();
    canvas.scale(scale, scale);
    const frame = Math.min(views.length - 1, Math.max(0, Math.round(currentTime * FPS)));
    const { cx, cy, scale: s } = views[frame];
    const aim = (target: SkCanvas) => {
      target.translate(MAP.x + MAP.width / 2, MAP.y + MAP.height / 2);
      target.scale(s, s);
      target.translate(-cx, -cy);
    };

    if (!map) {
      canvas.drawPicture(scene.background);
    } else {
      const shared = globalThis as unknown as { __driveLogRecapTiles?: TileCache };
      let store = shared.__driveLogRecapTiles;
      if (!store) {
        const surface = Skia.Surface.MakeOffscreen(TILE_RASTER, TILE_RASTER);
        if (!surface) throw new Error('recap tile surface');
        store = { surface, scene: sceneId, images: {} };
        shared.__driveLogRecapTiles = store;
      }
      const { now, old, oldAlpha } = map.frames[frame];
      for (const id of Object.keys(store.images)) {
        const i = Number(id);
        if (store.scene === sceneId && (now.includes(i) || old.includes(i))) continue;
        store.images[i].dispose();
        delete store.images[i];
      }
      store.scene = sceneId;

      const tileImage = (i: number) => {
        const known = store.images[i];
        if (known) return known;
        const tile = map.tiles[i];
        const c = store.surface.getCanvas();
        c.clear(map.land);
        c.save();
        c.scale(TILE_RASTER / TILE_UNITS, TILE_RASTER / TILE_UNITS);
        fill.setColor(map.green);
        c.drawPath(tile.green, fill);
        fill.setColor(map.water);
        c.drawPath(tile.water, fill);
        for (const road of tile.roads) {
          stroke.setColor(road.color);
          stroke.setStrokeWidth(road.width);
          c.drawPath(road.path, stroke);
        }
        c.restore();
        store.surface.flush();
        const image = store.surface.makeImageSnapshot();
        store.images[i] = image;
        return image;
      };
      const drawTiles = (list: number[], alpha: number) => {
        tilePaint.setAlphaf(alpha);
        for (const i of list) {
          const tile = map.tiles[i];
          // 타일 사이에 틈이 보이지 않게 조금 겹친다
          const over = 0.5 / s;
          canvas.drawImageRectOptions(
            tileImage(i),
            { x: 0, y: 0, width: TILE_RASTER, height: TILE_RASTER },
            { x: tile.x - over, y: tile.y - over, width: tile.side + 2 * over, height: tile.side + 2 * over },
            FilterMode.Linear,
            MipmapMode.None,
            tilePaint
          );
        }
      };
      canvas.clear(map.land);
      canvas.save();
      aim(canvas);
      drawTiles(now, 1);
      if (oldAlpha > 0) drawTiles(old, oldAlpha);
      canvas.restore();
    }

    if (!map) canvas.saveLayer();
    const t = currentTime - drawStart;
    const inHighlight = plan.longest !== null ? ease((currentTime - drawEnd) / 0.4) : 0;
    const inOutro = ease((currentTime - outroStart) / 0.4);
    // 글자는 겹쳐 보이지 않게 앞 장면이 사라진 뒤에 다음 장면이 나온다
    const leave = (at: number) => 1 - ease((currentTime - at) / 0.18);
    const enter = (at: number) => ease((currentTime - at - 0.18) / 0.22);

    if (t >= 0) {
      let detail = 0;
      while (detail + 1 < COARSE_M.length && COARSE_M[detail + 1] * s <= 1.2) detail++;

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
            stroke.setColor(color(fresh ? FRESH : ROUTE, (fresh ? l.freshStrength : l.strength) * level * share));
            for (const p of l.drive.pieces) {
              if (p.fresh === fresh && Math.abs(p.level - level) < 1e-6) target.drawPath(p.paths[detail], stroke);
            }
          }
        }
      };
      // 겹치는 길이 쌓여 밝아지지 않게, 따로 둔 투명한 면에서 어두운 것부터 덮어쓴다
      const drawRoutes = (target: SkCanvas, layers: Layer[]) => {
        layers.sort((a, b) => a.strength - b.strength);
        stroke.setBlendMode(BlendMode.Src);
        pass(target, layers, 22, 0.16, false);
        pass(target, layers, 22, 0.2, true);
        pass(target, layers, 7, 1, false);
        pass(target, layers, 7, 1, true);
        stroke.setBlendMode(BlendMode.SrcOver);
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
        const key = [sceneId, settled.length, cx, cy, s, inHighlight, inOutro].join('|');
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
      if (settling.length > 0) {
        canvas.saveLayer();
        aim(canvas);
        drawRoutes(canvas, settling);
        canvas.restore();
      }
      canvas.save();
      aim(canvas);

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
            let path = p.paths[detail];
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

    canvas.drawPicture(scene.shade);
    if (!map) canvas.restore();
    if (map) {
      for (const l of map.labels) {
        const x = MAP.x + MAP.width / 2 + (l.x - cx) * s;
        const y = MAP.y + MAP.height / 2 + (l.y - cy) * s + 12;
        // 카메라가 움직여 글자 자리로 들어가는 지명은 사라지게 한다
        const inside = clamp((y - MAP.y - 20) / 50) * clamp((MAP.y + MAP.height + 20 - y) / 50);
        const shown = inside * clamp((currentTime - l.from - (l.from > 0 ? 0.4 : 0)) / 0.3) * (1 - clamp((currentTime - l.to) / 0.2));
        if (shown <= 0) continue;
        halo.setColor(color(BG, 0.8 * shown));
        canvas.drawText(l.text, x - l.width / 2, y, halo, map.font);
        write(l.text, x - l.width / 2, y, map.font, TEXT, 0.72 * shown);
      }
      write(MAP_CREDIT, LEFT, 1700, map.credit, MUTED, 0.6);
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
      for (const k of c.chars) write(k.c, k.x, 1540, fonts.number, TEXT, counting);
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

/** 진행률에서 지도를 받는 몫 */
const MAP_SHARE = 0.15;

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

export type RecapVideo = { uri: string; /** 만드는 데 걸린 시간 */ ms: number; bytes: number; /** 지도를 받지 못해 격자로 만들었는지 */ mapFailed: boolean };

/** 기간의 영상을 만든다. 기록이 없으면 null. 취소하면 던진다. */
export async function createRecapVideo({
  period,
  withMap,
  i18n,
  typeface,
  signal,
  onProgress,
}: {
  period: RecapPeriod;
  /** 지도 배경. 끄면 격자 배경이다. */
  withMap: boolean;
  i18n: Localized;
  typeface: SkTypeface;
  signal: AbortSignal;
  /** 0~1 */
  onProgress: (progress: number) => void;
}): Promise<RecapVideo | null> {
  const began = Date.now();
  const now = new Date();
  const loaded = await loadPlan(period, now, signal);
  if (!loaded) return null;
  const { plan, world } = loaded;
  const lang = i18n.language === 'ko' ? 'ko' : 'en';
  const map = withMap
    ? await buildMap(plan, world, lang, typeface, signal, (share) => onProgress(share * MAP_SHARE)).catch((e) => {
        throwIfAborted(signal);
        console.warn(e);
        return null;
      })
    : null;
  const before = map ? MAP_SHARE : 0;
  const scene = buildScene(plan, map, period, now, i18n, typeface);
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
    onProgress: ({ framesCompleted, nbFrames }) => onProgress(before + (1 - before) * (framesCompleted / nbFrames)),
  });
  return { uri: file.uri, ms: Date.now() - began, bytes: file.size, mapFailed: withMap && !map };
}
