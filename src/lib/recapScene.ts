/**
 * 월간 리캡의 한 프레임을 그린다. 미리보기(화면)와 저장할 영상이 같은 코드를 쓴다.
 * 무엇을 언제 그릴지는 recap.ts, 꾸미기 값은 recapStyle.ts가 정한다.
 * createDrawer가 돌려주는 함수는 화면 스레드나 영상 저장 스레드에서 프레임마다 실행된다.
 */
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
  type SkPaint,
  type SkPath,
  type SkSurface,
  type SkTypeface,
} from '@shopify/react-native-skia';

import { getDriveTrack, listDrives, type Drive } from './db';
import { formatDuration } from './format';
import type { Localized } from './i18n';
import {
  cleanPoints,
  dayRange,
  distanceAt,
  driveAt,
  FADE_STEPS,
  inRange,
  planRecap,
  SCENE,
  toTrack,
  VisitedRoads,
  type Range,
  type RecapPlan,
  type RecapSource,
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
import { GLOW, LOOKS, ROUTE_PALETTE, SHADE_GAIN, type Look, type RecapStyle, type RecapTexts } from './recapStyle';
import { loadTiles } from './recapTiles';

export const WIDTH = 1080;
export const HEIGHT = 1920;
const LEFT = 90;
const RIGHT = WIDTH - 90;
/** 거리 숫자를 바꾸는 간격(프레임) */
const COUNT_FRAMES = 3;

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const rgba = (hex: string, alpha: number) => Float32Array.of(...rgb(hex), alpha);

// ── 기록 읽기 ───────────────────────────────────────────

/** 긴 계산 사이에 화면이 멈추지 않게 쉬어 간다 */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const throwIfAborted = (signal: AbortSignal) => {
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

/** 기간이나 고른 기록의 주행을 읽어 계획을 세운다. 기록이 없으면 null */
async function loadPlan({ range, ids }: RecapSource, signal: AbortSignal): Promise<{ plan: RecapPlan; world: World } | null> {
  const all = listDrives();
  const picked = ids && new Set(ids);
  const drives = (picked ? all.filter((d) => picked.has(d.id)) : inRange(all, range)).filter((d) => d.route.length > 1);
  if (drives.length === 0) return null;

  const area = bounds(drives.flatMap((d) => d.route));
  const { project, world } = mapProjector({ lat: (area.minLat + area.maxLat) / 2, lon: (area.minLon + area.maxLon) / 2 });

  // 고르지 않은 기록도 먼저 달렸다면 처음 간 길이 아니다
  const starts = drives.map((d) => d.startedAt);
  const first = Math.min(...starts);
  const last = Math.max(...starts);
  const used = new Set(drives.map((d) => d.id));
  const unused = all.filter((d) => !used.has(d.id) && d.startedAt < last).sort((a, b) => a.startedAt - b.startedAt);
  const visited = unused.length > 0 ? new VisitedRoads() : null;
  const skipped = [];
  // 이번에 달린 지역과 겹치는 예전 주행만 읽는다 (0.01도는 약 1km)
  const overlaps = (d: Drive) => {
    const b = bounds(d.route);
    const m = 0.01;
    return b.minLat <= area.maxLat + m && b.maxLat >= area.minLat - m && b.minLon <= area.maxLon + m && b.maxLon >= area.minLon - m;
  };
  for (const d of unused.filter(overlaps)) {
    const track = toTrack(cleanPoints(getDriveTrack(d.id)).map(project), 10);
    if (d.startedAt < first) visited?.add(track);
    else skipped.push({ startedAt: d.startedAt, track });
    await breathe();
    throwIfAborted(signal);
  }

  const withPoints = [];
  for (const d of drives) {
    withPoints.push({ startedAt: d.startedAt, distanceM: d.distanceM, movingMs: d.movingMs, points: cleanPoints(getDriveTrack(d.id)) });
    await breathe();
    throwIfAborted(signal);
  }
  const plan = planRecap(withPoints, project, visited, skipped);
  return plan && { plan, world };
}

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

/** 밝기와 색이 같은 조각을 한 경로로 합친다. 조각마다 그리면 주행이 많은 달에 느리다. */
const mergePieces = (pieces: RecapPlan['drives'][number]['pieces']) => {
  const merged = [];
  for (let level = 1; level <= FADE_STEPS; level++) {
    for (const fresh of [false, true]) {
      const lines = pieces.filter((p) => p.level === level && p.fresh === fresh && p.points.length > 1).map((p) => p.points);
      if (lines.length === 0) continue;
      merged.push({ level, fresh, paths: COARSE_M.map((m) => toShape(m === 0 ? lines : lines.map((l) => thin(l, m)))) });
    }
  }
  return merged;
};

/** 이어진 주행을 이만큼씩 묶어 둔다. 모두 그린 뒤에는 묶음 하나로 그린다. */
const GROUP = 6;

let lastId = 0;

/** 꾸미기와 상관없이 한 번만 읽는 것. 설정을 바꿔도 다시 만들지 않는다. 기록이 없으면 null */
export async function prepareRecap(source: RecapSource, signal: AbortSignal) {
  const loaded = await loadPlan(source, signal);
  if (!loaded) return null;
  const { plan, world } = loaded;
  // 가장 긴 주행은 강조할 때 밝기가 달라져 따로 둔다
  const others = plan.drives.map((_, i) => i).filter((i) => i !== plan.longest);
  const groups = [];
  for (let i = 0; i + GROUP <= others.length; i += GROUP) {
    const members = others.slice(i, i + GROUP);
    groups.push({
      members,
      end: Math.max(...members.map((k) => plan.drives[k].end)),
      shapes: mergePieces(members.flatMap((k) => plan.drives[k].pieces)),
    });
    await breathe();
    throwIfAborted(signal);
  }
  return {
    id: ++lastId,
    source,
    plan,
    world,
    groups,
    drives: plan.drives.map((d) => ({
      shapes: mergePieces(d.pieces),
      start: d.start,
      end: d.end,
      length: d.length,
      pieces: d.pieces
        .filter((p) => p.points.length > 1)
        .map((p) => {
          const fine = toShape([p.points]);
          return {
            from: p.from,
            to: p.to,
            level: p.level / FADE_STEPS,
            fresh: p.fresh,
            paths: COARSE_M.map((m) => (m === 0 ? fine : toShape([thin(p.points, m)]))),
            measure: Skia.ContourMeasureIter(fine, false, 1).next(),
          };
        }),
    })),
  };
}

export type PreparedRecap = NonNullable<Awaited<ReturnType<typeof prepareRecap>>>;

// ── 지도 ──────────────────────────────────────────────

/** 타일을 그려 두는 그림의 한 변(픽셀) */
const TILE_RASTER = 1024;
const ROAD_ALPHA: Record<Road, number> = { minor: 0.07, tertiary: 0.09, secondary: 0.11, primary: 0.14, trunk: 0.17, motorway: 0.22 };
/** 도로 굵기. 멀리서 볼수록 큰길만 가늘게 남긴다. 0이면 그리지 않는다. */
const roadWidths = (z: number): Record<Road, number> =>
  z <= 7
    ? { minor: 0, tertiary: 0, secondary: 0, primary: 1.5, trunk: 2.5, motorway: 3.5 }
    : z <= 10
      ? { minor: 0, tertiary: 0, secondary: 1.5, primary: 2.5, trunk: 3.5, motorway: 4.5 }
      : z <= 12
        ? { minor: 1.5, tertiary: 2.5, secondary: 3.5, primary: 5, trunk: 6.5, motorway: 7.5 }
        : { minor: 4, tertiary: 6, secondary: 8, primary: 10, trunk: 11, motorway: 12 };

/** 지도에 쓸 타일을 내려받아 그릴 모양으로 바꾼다. 색은 꾸미기에 따라 달라져 여기서 정하지 않는다. */
export async function loadRecapMap(
  { plan: { views, shots }, world }: PreparedRecap,
  { language }: Localized,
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
    const shape = readTile(files[i], language);
    shapes.push(shape);
    const widths = roadWidths(tiles[i].z);
    drawn.push({
      ...tileBox(world, tiles[i]),
      water: toShape(shape.water),
      green: toShape(shape.green),
      roads: ROADS.filter((r) => widths[r] > 0 && shape.roads[r].length > 0).map((r) => ({
        path: toShape(shape.roads[r]),
        width: (widths[r] * TILE_UNITS) / TILE_RASTER,
        alpha: ROAD_ALPHA[r],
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
  // 글꼴에 없는 글자는 실제로 놓을 때 기기 글꼴로 그린다. 고르는 단계의 폭은 넉넉한 어림값이면 된다.
  const widthOf = (s: string) => (font.getGlyphIDs(s).every((id) => id > 0) ? font.getTextWidth(s) : [...s].length * 36);
  const labels = pickLabels(shots, placesOf, widthOf);
  return { tiles: drawn, frames, labels, credit: Skia.Font(typeface, 22) };
}

export type RecapMap = Awaited<ReturnType<typeof loadRecapMap>>;

// ── 배경 ──────────────────────────────────────────────

const picture = (draw: (canvas: SkCanvas, paint: SkPaint) => void) => {
  const recorder = Skia.PictureRecorder();
  draw(recorder.beginRecording(Skia.XYWHRect(0, 0, WIDTH, HEIGHT)), Skia.Paint());
  return recorder.finishRecordingAsPicture();
};

const gain = (k: number) =>
  k === 1 ? null : Skia.ColorFilter.MakeMatrix([k, 0, 0, 0, 0, 0, k, 0, 0, 0, 0, 0, k, 0, 0, 0, 0, 0, 1, 0]);

const washShader = (wash: [string, string, string]) =>
  Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: WIDTH * 0.6, y: HEIGHT }, wash.map((c) => Skia.Color(c)), [0, 0.5, 1], TileMode.Clamp);

/** 지도를 끈 배경. 은은한 빛이나 그라데이션 위에 옅은 격자를 놓는다. */
const gridBackground = (look: Look, brightness: number) =>
  picture((canvas, paint) => {
    const filter = gain(brightness);
    const layer = Skia.Paint();
    if (filter) layer.setColorFilter(filter);
    canvas.saveLayer(layer);
    paint.setColor(Skia.Color(look.bg));
    canvas.drawPaint(paint);
    if (look.center) {
      const center = { x: WIDTH / 2, y: MAP.y + MAP.height / 2 };
      paint.setShader(
        Skia.Shader.MakeRadialGradient(center, 900, [Skia.Color(look.center), Skia.Color(look.bg)], null, TileMode.Clamp)
      );
      canvas.drawPaint(paint);
    }
    if (look.wash) {
      paint.setShader(washShader(look.wash));
      paint.setAlphaf(0.75);
      canvas.drawPaint(paint);
    }
    const grid = Skia.Paint();
    grid.setColor(rgba(look.map.road, 0.045));
    grid.setStrokeWidth(2);
    for (let x = LEFT; x <= WIDTH; x += 90) canvas.drawLine(x, 0, x, HEIGHT, grid);
    for (let y = 80; y <= HEIGHT; y += 90) canvas.drawLine(0, y, WIDTH, y, grid);
    canvas.restore();
  });

/** 글자가 놓이는 위아래를 누른다. 지도는 어둡게 덮고, 격자 배경에서는 경로만 지워 격자를 그대로 남긴다. */
const shade = (look: Look, eraseOnly: boolean) =>
  picture((canvas, paint) => {
    const bg = (alpha: number) => rgba(look.bg, alpha);
    const k = look.wash ? 0.8 : 1;
    paint.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: 0, y: 0 },
        { x: 0, y: HEIGHT },
        [bg(0.92 * k), bg(0.75 * k), bg(0), bg(0), bg(0.82 * k), bg(0.94 * k)],
        [0, 0.17, MAP.y / HEIGHT, (MAP.y + MAP.height) / HEIGHT, 0.72, 1],
        TileMode.Clamp
      )
    );
    if (eraseOnly) paint.setBlendMode(BlendMode.DstOut);
    canvas.drawPaint(paint);
  });

// ── 장면 ──────────────────────────────────────────────

/** 기간을 적는 말. 달이면 "2026년 12월", 직접 고른 날이면 "12월 1일 – 12월 15일" */
export function periodLabel({ start, end }: Range, fmt: Localized['fmt'], now = new Date(), since = start, byMonth = true) {
  const first = new Date(start);
  const last = new Date(end - 1);
  const wholeMonth = first.getDate() === 1 && new Date(first.getFullYear(), first.getMonth() + 1, 1).getTime() === end;
  if (wholeMonth && byMonth) return fmt.monthYear(start);
  // 최근 1년 안이면 월일만으로 헷갈리지 않는다
  const recent = now.getTime() - since < 365 * 86_400_000;
  const day = (d: Date) => (recent ? fmt.monthDay(d.getTime()) : fmt.yearMonthDay(d.getTime()));
  return first.toDateString() === last.toDateString() ? day(first) : `${day(first)} – ${day(last)}`;
}

/** 사용자가 적은 문구. 이모지처럼 글꼴에 없는 글자는 기기 글꼴로 그리고, 길면 글자를 줄여 자리에 맞춘다. */
function textBlock(text: string, typeface: SkTypeface, color: string, sizes: number[], width: number, maxLines: number) {
  const provider = Skia.TypefaceFontProvider.Make();
  provider.registerFont(typeface, 'Recap');
  const make = (fontSize: number) => {
    const p = Skia.ParagraphBuilder.Make({}, provider)
      .pushStyle({ color: Skia.Color(color), fontFamilies: ['Recap'], fontSize, heightMultiplier: 1.16 })
      .addText(text)
      .build();
    p.layout(width);
    return p;
  };
  let paragraph = make(sizes[0]);
  for (const size of sizes.slice(1)) {
    if (paragraph.getLineMetrics().length <= maxLines) break;
    paragraph = make(size);
  }
  return { picture: picture((canvas) => paragraph.paint(canvas, 0, 0)), height: paragraph.getHeight() };
}

/** 한 줄 글자. 앱 글꼴로 그릴 수 없는 언어면 기기 글꼴로 미리 그려 둔 그림을 쓴다. */
type Ink = { text: string; font: ReturnType<typeof Skia.Font>; width: number; image: { picture: ReturnType<typeof picture>; baseline: number } | null };

/** 글자가 width보다 길면 줄여서 맞춘다 */
function makeInk(text: string, typeface: SkTypeface, size: number, color: string, width = Infinity, halo?: string): Ink {
  const font = Skia.Font(typeface, size);
  if (font.getGlyphIDs(text).every((id) => id > 0)) {
    const full = font.getTextWidth(text);
    if (full <= width) return { text, font, width: full, image: null };
    return { text, font: Skia.Font(typeface, (size * width) / full), width, image: null };
  }
  const provider = Skia.TypefaceFontProvider.Make();
  provider.registerFont(typeface, 'Recap');
  const make = (fontSize: number) => {
    // 오른쪽에서 왼쪽으로 쓰는 글자도 자리의 왼쪽에 붙도록 폭을 글자에 맞춘다
    const p = Skia.ParagraphBuilder.Make({}, provider)
      .pushStyle({
        color: Skia.Color(color),
        fontFamilies: ['Recap'],
        fontSize,
        fontStyle: { weight: 800 },
        ...(halo && { shadows: [{ color: Skia.Color(halo), blurRadius: 6 }] }),
      })
      .addText(text)
      .build();
    p.layout(100_000);
    const own = Math.ceil(p.getLongestLine()) + 1;
    p.layout(own);
    return { p, own };
  };
  let made = make(size);
  if (made.own > width) made = make((size * width) / made.own);
  const { p, own } = made;
  return { text, font, width: own, image: { picture: picture((canvas) => p.paint(canvas, 0, 0)), baseline: p.getLineMetrics()[0]?.baseline ?? size } };
}

/** 꾸미기 값을 입힌 장면. 가벼워서 설정을 바꿀 때마다 새로 만든다. */
export function buildScene({
  prepared: { id, source, plan, drives, groups },
  map,
  style,
  texts,
  i18n: { t, fmt },
  typeface,
}: {
  prepared: PreparedRecap;
  /** null이면 격자 배경 */
  map: RecapMap | null;
  style: RecapStyle;
  texts: RecapTexts;
  i18n: Localized;
  typeface: SkTypeface;
}) {
  const look = LOOKS[style.preset];
  const palette = ROUTE_PALETTE[style.route];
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

  const { range, ids } = source;
  const period = periodLabel(range, fmt, new Date(), range.start, !ids);
  // 기간이 1년 넘게 거슬러 가면 모든 날짜에 연도를 붙인다
  const days = (first: number, last: number) => periodLabel(dayRange(new Date(first), new Date(last)), fmt, new Date(), range.start);
  const unitLabel = (first: number, last: number) =>
    plan.by === 'month' ? fmt.monthYear(first) : plan.by === 'year' ? fmt.year(first) : days(first, last);
  const accent = palette.label ?? palette.route;
  const ink = (text: string, size: number, color: string, width = RIGHT - LEFT) => makeInk(text, typeface, size, color, width);
  const brandWidth = fonts.label.getTextWidth('DriveLog');
  const posterWidth = RIGHT - LEFT - (style.brand ? brandWidth + 40 : 0);
  const longest = plan.longest === null ? null : plan.drives[plan.longest];
  const dates = new Map<string, Ink>();
  const dateInk = (text: string) => {
    const made = dates.get(text) ?? ink(text, 46, accent);
    dates.set(text, made);
    return made;
  };
  return {
    id: ++lastId,
    /** 지도 타일 그림을 다시 써도 되는지 알아보는 값 */
    tileKey: `${id}|${style.preset}`,
    seconds: plan.seconds,
    longest: plan.longest,
    views: plan.views,
    tips: plan.tips,
    drives,
    groups,
    map,
    fonts,
    background: map ? null : gridBackground(look, SHADE_GAIN[style.shade]),
    shade: shade(look, !map),
    wash: map && look.wash ? washShader(look.wash) : null,
    gain: map ? gain(SHADE_GAIN[style.shade]) : null,
    tile: {
      land: Skia.Color(look.map.land),
      water: Skia.Color(look.map.water),
      green: Skia.Color(look.map.green),
      road: rgb(look.map.road),
    },
    colors: {
      bg: rgb(look.bg),
      text: rgb(look.text),
      muted: rgb(look.muted),
      route: rgb(palette.route),
      fresh: rgb(palette.fresh),
      label: rgb(palette.label ?? palette.route),
    },
    labels: map ? map.labels.map((l) => ({ ...l, ink: makeInk(l.text, typeface, 36, look.text, 500, look.bg) })) : [],
    glow: GLOW[style.glow],
    lines: look.lines,
    neon: look.neon,
    particles: style.particles,
    pop: style.numbers === 'pop',
    brand: style.brand,
    period: {
      opening: ink(period, 116, look.text),
      running: ink(period, 46, look.muted),
      poster: ink(period, 64, look.text, posterWidth),
      posterSmall: ink(period, 36, accent, posterWidth),
    },
    title: { opening: ink(t('recap.myDrives'), 64, accent), poster: ink(t('recap.myDrives'), 36, accent, posterWidth) },
    custom: texts.title
      ? {
          opening: textBlock(texts.title, typeface, look.text, [116, 104, 92, 80], RIGHT - LEFT, 2),
          poster: textBlock(texts.title, typeface, look.text, [64, 58, 52, 46], posterWidth, 2),
        }
      : null,
    comment: texts.comment ? textBlock(texts.comment, typeface, look.text, [42, 38, 34, 30, 26], RIGHT - LEFT, 1) : null,
    brandWidth,
    driveWidth: fonts.label.getTextWidth('Drive'),
    // 숫자·날짜 표시는 화면 쪽에서만 만들 수 있어 프레임마다의 글자를 미리 만든다.
    // 매 프레임 바뀌면 잔상이 겹쳐 보여 1초에 10번만 바꾼다. 끝은 정확히 맞춘다.
    counter: Array.from({ length: (SCENE.draw * FPS) / COUNT_FRAMES + 1 }, (_, i) => {
      const at = (i * COUNT_FRAMES) / FPS;
      return { ...counted(distanceAt(plan.drives, at)), date: dateInk(unitLabel(...plan.drives[driveAt(plan.drives, at)].unit)) };
    }),
    highlight: longest && { ...number(longest.distanceM), label: ink(t('recap.longest'), 46, accent), date: ink(days(longest.startedAt, longest.startedAt), 36, look.muted) },
    total: number(plan.totals.distanceM),
    stats: [
      { label: ink(t('metric.driveCount'), 36, look.muted, 280), value: fmt.decimal(plan.totals.count, 0) },
      { label: ink(t('metric.drivingTime'), 36, look.muted, RIGHT - LEFT - 300), value: formatDuration(plan.totals.movingMs) },
    ],
  };
}

export type RecapScene = ReturnType<typeof buildScene>;

// ── 그리기 ─────────────────────────────────────────────

/** 그려 둔 지도 타일. 화면에서 벗어나면 지워 메모리를 아낀다. */
type TileCache = { surface: SkSurface; key: string; images: Record<number, SkImage> };
/** 이미 그린 경로를 담아 두는 그림. 스레드마다 하나씩 있고 다음 장면도 같은 표면을 다시 쓴다. */
type LayerCache = { lines: SkSurface; surface: SkSurface; width: number; height: number; key: string; image: SkImage | null };

/** 파티클이 떠 있는 시간(프레임)과 프레임마다 생기는 수 */
const SPARK_FRAMES = 27;
const SPARKS_PER_FRAME = 2;

const starPath = () => {
  const b = Skia.PathBuilder.Make();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 1 : 0.26;
    const a = (i * Math.PI) / 4;
    if (i === 0) b.moveTo(r, 0);
    else b.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  return b.close().detach();
};

export type RecapDrawer = (canvas: SkCanvas, currentTime: number, width: number, height: number) => void;

/** width×height 자리에 그린다. density는 화면에서 1이 차지하는 실제 픽셀 수다. */
export function createDrawer(scene: RecapScene, density: number): RecapDrawer {
  const stroke = Skia.Paint();
  stroke.setStyle(PaintStyle.Stroke);
  stroke.setStrokeCap(StrokeCap.Round);
  stroke.setStrokeJoin(StrokeJoin.Round);
  stroke.setAntiAlias(true);
  const blur = stroke.copy();
  const text = Skia.Paint();
  text.setAntiAlias(true);
  const fade = Skia.Paint();
  const tilePaint = Skia.Paint();
  if (scene.gain) tilePaint.setColorFilter(scene.gain);
  const fill = Skia.Paint();
  fill.setAntiAlias(true);
  const washPaint = Skia.Paint();
  if (scene.wash) {
    washPaint.setShader(scene.wash);
    washPaint.setBlendMode(BlendMode.Screen);
    washPaint.setAlphaf(0.5);
  }
  // 경로 위에서도 지명이 읽히게 두르는 어두운 테두리
  const halo = stroke.copy();
  halo.setStrokeWidth(9);
  const spark = Skia.Paint();
  spark.setAntiAlias(true);
  if (scene.particles === 'light') spark.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 4, true));
  const star = starPath();
  // 선을 그린 그림을 통째로 흐려 빛을 만든다. 굵은 선을 여러 번 긋는 것보다 훨씬 빠르다.
  const glows = scene.glow.blurs.map(([sigma, strength]) => {
    const [r, g, b] = scene.colors.route;
    // 네온은 밝은 길도 경로 색으로 빛난다
    const tint = scene.neon
      ? [0, 0, 0, 0, r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0, 0, 0, strength, 0]
      : [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, strength, 0];
    const paint = Skia.Paint();
    paint.setImageFilter(
      Skia.ImageFilter.MakeColorFilter(Skia.ColorFilter.MakeMatrix(tint), Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Decal, null))
    );
    return paint;
  });

  const { longest, seconds, drives, groups, fonts, views, tips, map, tile: tileColors, glow, lines, neon, particles } = scene;
  const { bg: BG, text: TEXT, muted: MUTED, route: ROUTE, fresh: FRESH, label: LABEL } = scene.colors;
  const WHITE: RGB = [1, 1, 1];
  const ACCENT = rgb('#FF8A3D');
  const sceneId = scene.id;
  const drawStart = SCENE.title;
  const drawEnd = drawStart + SCENE.draw;
  const outroStart = seconds - SCENE.outro;

  return (canvas, currentTime, width, height) => {
    'worklet';
    const scale = width / WIDTH;
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const ease = (v: number) => {
      const c = clamp(v);
      return c * c * (3 - 2 * c);
    };
    /** 살짝 넘쳤다가 제 크기로 돌아온다 */
    const popAt = (since: number) => {
      const c = clamp(since / 0.45) - 1;
      return scene.pop ? Math.max(0.01, 1 + 2.9 * c * c * c + 1.9 * c * c) : 1;
    };
    const color = (c: number[], alpha = 1) => Float32Array.of(c[0], c[1], c[2], alpha);
    const write = (s: string, x: number, y: number, font: typeof fonts.title, c: number[], alpha: number) => {
      if (alpha <= 0) return;
      text.setColor(color(c, alpha));
      canvas.drawText(s, x, y, text, font);
    };
    const paste = (block: { picture: ReturnType<typeof picture> }, x: number, y: number, alpha: number) => {
      if (alpha <= 0) return;
      fade.setAlphaf(alpha);
      canvas.saveLayer(fade);
      canvas.translate(x, y);
      canvas.drawPicture(block.picture);
      canvas.restore();
    };
    const put = (ink: Ink, x: number, y: number, c: number[], alpha: number) => {
      if (ink.image) paste(ink.image, x, y - ink.image.baseline, alpha);
      else write(ink.text, x, y, ink.font, c, alpha);
    };
    /** 숫자 묶음을 왼쪽 아래를 기준으로 키우며 그린다 */
    const popped = (since: number, y: number, draw: () => void) => {
      const k = popAt(since);
      canvas.save();
      canvas.translate(LEFT, y);
      canvas.scale(k, k);
      canvas.translate(-LEFT, -y);
      draw();
      canvas.restore();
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
      if (scene.background) canvas.drawPicture(scene.background);
      canvas.saveLayer();
    } else {
      const shared = globalThis as unknown as { __driveLogRecapTiles?: TileCache };
      let store = shared.__driveLogRecapTiles;
      if (!store) {
        const surface = Skia.Surface.MakeOffscreen(TILE_RASTER, TILE_RASTER);
        if (!surface) throw new Error('recap tile surface');
        store = { surface, key: '', images: {} };
        shared.__driveLogRecapTiles = store;
      }
      const { now, old, oldAlpha } = map.frames[frame];
      for (const id of Object.keys(store.images)) {
        const i = Number(id);
        if (store.key === scene.tileKey && (now.includes(i) || old.includes(i))) continue;
        store.images[i].dispose();
        delete store.images[i];
      }
      store.key = scene.tileKey;

      const tileImage = (i: number) => {
        const known = store.images[i];
        if (known) return known;
        const tile = map.tiles[i];
        const c = store.surface.getCanvas();
        c.clear(tileColors.land);
        c.save();
        c.scale(TILE_RASTER / TILE_UNITS, TILE_RASTER / TILE_UNITS);
        fill.setColor(tileColors.green);
        c.drawPath(tile.green, fill);
        fill.setColor(tileColors.water);
        c.drawPath(tile.water, fill);
        for (const road of tile.roads) {
          stroke.setColor(color(tileColors.road, road.alpha));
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
          const over = 0.5 / s / (scale * density);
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
      canvas.save();
      aim(canvas);
      drawTiles(now, 1);
      if (oldAlpha > 0) drawTiles(old, oldAlpha);
      canvas.restore();
      if (scene.wash) canvas.drawPaint(washPaint);
    }

    const t = currentTime - drawStart;
    const inHighlight = longest !== null ? ease((currentTime - drawEnd) / 0.4) : 0;
    const inOutro = ease((currentTime - outroStart) / 0.4);
    // 글자는 겹쳐 보이지 않게 앞 장면이 사라진 뒤에 다음 장면이 나온다
    const leave = (at: number) => 1 - ease((currentTime - at) / 0.18);
    const enter = (at: number) => ease((currentTime - at - 0.18) / 0.22);

    if (t >= 0) {
      let detail = 0;
      while (detail + 1 < COARSE_M.length && COARSE_M[detail + 1] * s <= 1.2) detail++;

      type Layer = { shapes: (typeof drives)[number]['shapes']; strength: number; freshStrength: number };
      const settled: Layer[] = [];
      const settling: Layer[] = [];
      let active = -1;
      const grouped: Record<number, boolean> = {};
      let drawnCount = 0;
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
        if (longest !== null) {
          const target = i === longest ? 1 : 0.18;
          strength += (target - strength) * inHighlight;
          freshStrength += (target - freshStrength) * inHighlight;
        }
        strength += (0.85 - strength) * inOutro;
        freshStrength += (1 - freshStrength) * inOutro;
        drawnCount++;
        if (just > 0) settling.push({ shapes: d.shapes, strength, freshStrength });
        else if (!grouped[i]) {
          const group = groups.find((g) => g.members[0] === i && t - g.end >= 0.5);
          if (group) for (const k of group.members) grouped[k] = true;
          settled.push({ shapes: (group ?? d).shapes, strength, freshStrength });
        }
      }
      const settledCount = drawnCount - settling.length;

      const pass = (target: SkCanvas, layers: Layer[], w: number, fresh: boolean, c: RGB) => {
        stroke.setStrokeWidth(w / s);
        // 멀리서 보면 흐려지는 구간이 점보다 작아 그리지 않는다
        for (let step = 200 * s < 5 ? FADE_STEPS : 1; step <= FADE_STEPS; step++) {
          for (const l of layers) {
            const shape = l.shapes.find((p) => p.level === step && p.fresh === fresh);
            if (!shape) continue;
            stroke.setColor(color(c, ((fresh ? l.freshStrength : l.strength) * step) / FADE_STEPS));
            target.drawPath(shape.paths[detail], stroke);
          }
        }
      };
      // 겹치는 길이 쌓여 밝아지지 않게, 따로 둔 투명한 면에서 어두운 것부터 덮어쓴다
      const drawRoutes = (target: SkCanvas, layers: Layer[]) => {
        layers.sort((a, b) => a.strength - b.strength);
        stroke.setBlendMode(BlendMode.Src);
        pass(target, layers, lines.done, false, ROUTE);
        pass(target, layers, lines.done, true, FRESH);
        stroke.setBlendMode(BlendMode.SrcOver);
      };

      // 밝기와 화면 범위가 그대로면 지난 프레임에 그려 둔 그림을 다시 쓴다. 주행이 많은 달에 크게 빨라진다.
      if (settled.length > 0) {
        const store = globalThis as unknown as { __driveLogRecapLayer?: LayerCache };
        const w = Math.round(width * density);
        const h = Math.round(height * density);
        let cache = store.__driveLogRecapLayer;
        if (!cache || cache.width !== w || cache.height !== h) {
          const surface = Skia.Surface.MakeOffscreen(w, h);
          const line = Skia.Surface.MakeOffscreen(w, h);
          if (!surface || !line) throw new Error('recap layer surface');
          cache = { lines: line, surface, width: w, height: h, key: '', image: null };
          store.__driveLogRecapLayer = cache;
        }
        const key = [sceneId, settledCount, cx, cy, s, inHighlight, inOutro].join('|');
        if (cache.key !== key || !cache.image) {
          cache.image?.dispose();
          const k = scale * density;
          const layer = cache.lines.getCanvas();
          layer.clear(Float32Array.of(0, 0, 0, 0));
          layer.save();
          layer.scale(k, k);
          aim(layer);
          drawRoutes(layer, settled);
          layer.restore();
          cache.lines.flush();
          const drawnLines = cache.lines.makeImageSnapshot();
          if (glows.length === 0) cache.image = drawnLines;
          else {
            const out = cache.surface.getCanvas();
            out.clear(Float32Array.of(0, 0, 0, 0));
            for (const paint of glows) {
              out.save();
              out.scale(k, k);
              out.saveLayer(paint);
              out.scale(1 / k, 1 / k);
              out.drawImage(drawnLines, 0, 0);
              out.restore();
              out.restore();
            }
            out.drawImage(drawnLines, 0, 0);
            cache.surface.flush();
            cache.image = cache.surface.makeImageSnapshot();
            drawnLines.dispose();
          }
          cache.key = key;
        }
        canvas.save();
        canvas.scale(1 / (scale * density), 1 / (scale * density));
        canvas.drawImage(cache.image, 0, 0);
        canvas.restore();
      }
      if (settling.length > 0) {
        for (const paint of [...glows, undefined]) {
          canvas.saveLayer(paint);
          aim(canvas);
          drawRoutes(canvas, settling);
          canvas.restore();
        }
      }

      // 지금 그리는 주행. 강조할 때는 가장 긴 주행이 이 자리를 쓴다.
      const head = active >= 0 ? drives[active] : inHighlight > 0 && longest !== null ? drives[longest] : null;
      if (head) {
        canvas.save();
        aim(canvas);
        const reached = active >= 0 ? (head.length * (t - head.start)) / (head.end - head.start) : head.length;
        const shown = active >= 0 ? 1 : inHighlight * (1 - inOutro);
        if (glow.head) {
          blur.setStrokeWidth(glow.head.width / s);
          blur.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, glow.head.blur / s, true));
        }
        for (const part of ['glow', 'line', 'core']) {
          if ((part === 'glow' && !glow.head) || (part === 'core' && !neon)) continue;
          const paint = part === 'glow' ? blur : stroke;
          if (part === 'line') stroke.setStrokeWidth(lines.head / s);
          if (part === 'core') stroke.setStrokeWidth((lines.head * 0.4) / s);
          for (const p of head.pieces) {
            if (p.from >= reached) break;
            // 그리는 중인 조각은 지금까지 온 만큼만
            const path = p.to > reached && p.measure ? p.measure.getSegment(0, reached - p.from, true) : p.paths[detail];
            const c = part === 'core' ? WHITE : p.fresh && !(neon && part === 'glow') ? FRESH : ROUTE;
            const alpha = part === 'glow' ? (glow.head?.alpha ?? 0) * p.level : part === 'core' ? 0.85 : 1;
            paint.setColor(color(c, alpha * p.level * shown));
            canvas.drawPath(path, paint);
          }
        }
        canvas.restore();
      }

      // 끝점을 따라가며 흩어지는 입자. 시각만으로 정해져 미리보기와 영상이 같다.
      if (particles !== 'none') {
        const noise = (n: number) => {
          const v = Math.sin(n * 12.9898) * 43758.5453;
          return v - Math.floor(v);
        };
        for (let k = Math.max(0, frame - SPARK_FRAMES); k <= frame; k++) {
          const p = tips[k];
          if (!p) continue;
          const age = (frame - k) / SPARK_FRAMES;
          for (let j = 0; j < SPARKS_PER_FRAME; j++) {
            const seed = k * 7 + j * 3.3;
            const angle = noise(seed) * Math.PI * 2;
            const reach = (20 + 75 * noise(seed + 1)) * (1 - (1 - age) * (1 - age));
            const x = MAP.x + MAP.width / 2 + (p.x - cx) * s + Math.cos(angle) * reach;
            const y = MAP.y + MAP.height / 2 + (p.y - cy) * s + Math.sin(angle) * reach;
            const size = 0.5 + noise(seed + 2);
            if (particles === 'sparkle') {
              const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(age * 9 + noise(seed + 3) * 6));
              spark.setColor(color(FRESH, (1 - age) * twinkle));
              canvas.save();
              canvas.translate(x, y);
              canvas.rotate(noise(seed + 4) * 45 + age * 60, 0, 0);
              canvas.scale(17 * size * (1 - 0.5 * age), 17 * size * (1 - 0.5 * age));
              canvas.drawPath(star, spark);
              canvas.restore();
            } else {
              spark.setColor(color(j === 0 ? FRESH : ROUTE, 0.85 * (1 - age)));
              canvas.drawCircle(x, y - 50 * age, 7.5 * size, spark);
            }
          }
        }
      }
    }

    canvas.drawPicture(scene.shade);
    if (!map) canvas.restore();
    if (map) {
      for (const l of scene.labels) {
        const x = MAP.x + MAP.width / 2 + (l.x - cx) * s;
        const y = MAP.y + MAP.height / 2 + (l.y - cy) * s + 12;
        // 카메라가 움직여 글자 자리로 들어가는 지명은 사라지게 한다
        const inside = clamp((y - MAP.y - 20) / 50) * clamp((MAP.y + MAP.height + 20 - y) / 50);
        const shown = inside * clamp((currentTime - l.from - (l.from > 0 ? 0.4 : 0)) / 0.3) * (1 - clamp((currentTime - l.to) / 0.2));
        if (shown <= 0) continue;
        halo.setColor(color(BG, 0.8 * shown));
        if (!l.ink.image) canvas.drawText(l.text, x - l.ink.width / 2, y, halo, l.ink.font);
        put(l.ink, x - l.ink.width / 2, y, TEXT, 0.72 * shown);
      }
      write(MAP_CREDIT, LEFT, 1740, map.credit, MUTED, 0.6);
    }

    // 제목
    const title = ease(currentTime / 0.6) * (1 - ease((currentTime - drawStart + 0.4) / 0.4));
    if (scene.custom) {
      const top = 950 - scene.custom.opening.height / 2;
      paste(scene.custom.opening, LEFT, top, title);
    } else {
      put(scene.period.opening, LEFT, 930, TEXT, title);
      put(scene.title.opening, LEFT, 1030, LABEL, title);
    }

    // 그리는 동안의 기간, 날짜, 누적 거리
    const drawing = ease(t / 0.4);
    put(scene.period.running, LEFT, 340, MUTED, drawing * leave(outroStart));
    const counting = drawing * leave(drawEnd);
    if (counting > 0) {
      const c = scene.counter[Math.min(scene.counter.length - 1, Math.max(0, Math.ceil((t * FPS - 0.01) / COUNT_FRAMES)))];
      put(c.date, LEFT, 1380, LABEL, counting);
      popped(t, 1540, () => {
        for (const k of c.chars) write(k.c, k.x, 1540, fonts.number, TEXT, counting);
        write(c.unit, c.unitX, 1540, fonts.unit, TEXT, counting);
      });
    }

    // 가장 길었던 드라이브
    const h = scene.highlight;
    if (h) {
      const shown = enter(drawEnd) * leave(outroStart);
      put(h.label, LEFT, 1380, LABEL, shown);
      popped(currentTime - drawEnd - 0.18, 1540, () => {
        write(h.value, LEFT, 1540, fonts.number, TEXT, shown);
        write(h.unit, h.unitX, 1540, fonts.unit, TEXT, shown);
      });
      put(h.date, LEFT, 1606, MUTED, shown);
    }

    // 마지막 포스터. 움직임이 끝난 뒤에는 멈춰 있어 그대로 정지 화면이 된다.
    const poster = enter(outroStart);
    if (poster > 0) {
      if (scene.custom) {
        paste(scene.custom.poster, LEFT, 340 - scene.custom.poster.height, poster);
        put(scene.period.posterSmall, LEFT, 384, LABEL, poster);
      } else {
        put(scene.period.poster, LEFT, 320, TEXT, poster);
        put(scene.title.poster, LEFT, 384, LABEL, poster);
      }
      if (scene.brand) {
        const brandX = RIGHT - scene.brandWidth;
        write('Drive', brandX, 320, fonts.label, TEXT, poster);
        write('Log', brandX + scene.driveWidth, 320, fonts.label, scene.neon || glow.head ? ACCENT : MUTED, poster);
      }
      popped(currentTime - outroStart - 0.18, 1440, () => {
        write(scene.total.value, LEFT, 1440, fonts.number, TEXT, poster);
        write(scene.total.unit, scene.total.unitX, 1440, fonts.unit, TEXT, poster);
      });
      for (let i = 0; i < scene.stats.length; i++) {
        put(scene.stats[i].label, LEFT + i * 300, 1520, MUTED, poster);
        write(scene.stats[i].value, LEFT + i * 300, 1592, fonts.stat, TEXT, poster);
      }
      if (scene.comment) paste(scene.comment, LEFT, 1632, poster);
    }
    canvas.restore();
  };
}
