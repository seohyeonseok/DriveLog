/**
 * 리캡 영상의 지도 배경. 어느 타일을 언제 쓸지 정하고, 벡터 타일에서 그릴 것만 꺼낸다.
 * 데이터는 OpenStreetMap이고 OpenMapTiles 형식이다. 내려받기는 recapTiles.ts, 그리기는 recapVideo.ts에 있다.
 */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

import { STAGE, type Shot, type View, type XYPoint } from './recapCamera.ts';

/** 영상에 반드시 남겨야 하는 출처. 지도 데이터의 사용 조건이다. */
export const MAP_CREDIT = 'OpenFreeMap © OpenMapTiles  Data from OpenStreetMap';

const EARTH_M = 2 * Math.PI * 6378137;
const MAX_ZOOM = 14;
const MIN_ZOOM = 3;
/** 타일이 화면에서 이 크기(픽셀)부터 두 배까지일 때 쓴다 */
const TILE_PX = 640;
const FADE_FRAMES = 8;

export type LatLon = { lat: number; lon: number };
export type TileId = { z: number; x: number; y: number };

/** 메르카토르 평면의 위치. 0~1이고 y는 아래로 커진다. */
const mercator = ({ lat, lon }: LatLon) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: (lon + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
};

/** 지도와 꼭 맞는 좌표. 기준점 근처의 미터이고, 위쪽이 북쪽이며 y는 아래로 커진다. */
export function mapProjector(origin: LatLon) {
  const o = mercator(origin);
  const size = EARTH_M * Math.cos((origin.lat * Math.PI) / 180);
  const project = (p: LatLon): XYPoint => {
    const m = mercator(p);
    return { x: (m.x - o.x) * size, y: (m.y - o.y) * size };
  };
  return { project, world: { size, x: -o.x * size, y: -o.y * size } };
}

/** 세계 지도의 한 변(m)과 왼쪽 위 위치 */
export type World = { size: number; x: number; y: number };

export function tileBox(world: World, { z, x, y }: TileId) {
  const side = world.size / 2 ** z;
  return { x: world.x + x * side, y: world.y + y * side, side };
}

export const idealZoom = (world: World, scale: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.floor(Math.log2((world.size * scale) / TILE_PX))));

/** 화면 전체를 덮는 타일 */
export function tilesFor(world: World, view: View, z: number, frame: { width: number; height: number }): TileId[] {
  const n = 2 ** z;
  const side = world.size / n;
  const left = view.cx - (STAGE.x + STAGE.width / 2) / view.scale;
  const top = view.cy - (STAGE.y + STAGE.height / 2) / view.scale;
  const first = (v: number, o: number) => Math.max(0, Math.floor((v - o) / side));
  const last = (v: number, o: number) => Math.min(n - 1, Math.floor((v - o) / side));
  const out: TileId[] = [];
  for (let y = first(top, world.y); y <= last(top + frame.height / view.scale, world.y); y++)
    for (let x = first(left, world.x); x <= last(left + frame.width / view.scale, world.x); x++) out.push({ z, x, y });
  return out;
}

/** 프레임에 그릴 타일 번호. old는 단계가 바뀔 때 위에 겹쳐 사라지는 이전 타일 */
export type MapFrame = { now: number[]; old: number[]; oldAlpha: number };

/** 프레임마다 쓸 타일. 빠르게 지나가는 확대 단계는 내려받지 않고 가까운 단계를 늘려 쓴다. */
export function planMap(world: World, views: View[], frame: { width: number; height: number }): { tiles: TileId[]; frames: MapFrame[] } {
  const ideal = views.map((v) => idealZoom(world, v.scale));
  const slow = (i: number) => i === 0 || Math.abs(Math.log(views[i].scale / views[i - 1].scale)) < 0.02;
  const kept = new Set(ideal.filter((_, i) => slow(i)));
  const zooms = ideal.map((z) => [z, z - 1, z - 2].find((c) => kept.has(c)) ?? z);

  const tiles: TileId[] = [];
  const index = new Map<string, number>();
  const key = (t: TileId) => `${t.z}/${t.x}/${t.y}`;
  let change = -Infinity;
  let oldZoom = zooms[0];
  const frames = views.map((view, i) => {
    if (i > 0 && zooms[i] !== zooms[i - 1]) {
      change = i;
      oldZoom = zooms[i - 1];
    }
    const now = tilesFor(world, view, zooms[i], frame).map((t) => {
      const known = index.get(key(t));
      if (known !== undefined) return known;
      index.set(key(t), tiles.length);
      return tiles.push(t) - 1;
    });
    const oldAlpha = Math.max(0, 1 - (i - change + 1) / (FADE_FRAMES + 1));
    // 사라지는 쪽은 이미 쓴 타일만. 새로 내려받지 않는다.
    const old =
      oldAlpha > 0
        ? tilesFor(world, view, oldZoom, frame)
            .map((t) => index.get(key(t)))
            .filter((t) => t !== undefined)
        : [];
    return { now, old, oldAlpha };
  });
  return { tiles, frames };
}

// ── 타일 읽기 ───────────────────────────────────────────

export const ROADS = ['minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'] as const;
export type Road = (typeof ROADS)[number];
/** 타일 안의 좌표 범위. 모든 좌표를 여기에 맞춘다. */
export const TILE_UNITS = 4096;

export type Place = XYPoint & { name: string; kind: number; rank: number };
export type TileShapes = { water: XYPoint[][]; green: XYPoint[][]; roads: Record<Road, XYPoint[][]>; places: Place[] };

/** 남길 지명과 순서. 시 → 구 → 읍·면 → 신도시. 동·마을처럼 작은 이름은 뺀다. */
const PLACES = ['city', 'borough', 'town', 'suburb'];

/** 그 언어의 지명. 없으면 영어, 로마자, 현지 이름 순으로 쓴다. */
export function placeName(p: Record<string, unknown>, language: string) {
  const keys = [`name:${language}`, `name:${language.split('-')[0]}`, ...(language === 'ko' ? [] : ['name:en', 'name:latin']), 'name'];
  return String(keys.map((k) => p[k]).find(Boolean) ?? '');
}

export function readTile(bytes: Uint8Array, language: string): TileShapes {
  const { layers } = new VectorTile(new PbfReader(bytes));
  const out: TileShapes = {
    water: [],
    green: [],
    roads: { minor: [], tertiary: [], secondary: [], primary: [], trunk: [], motorway: [] },
    places: [],
  };
  const each = (name: string, visit: (props: Record<string, unknown>, lines: () => XYPoint[][]) => void) => {
    const layer = layers[name];
    if (!layer) return;
    const k = TILE_UNITS / layer.extent;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      visit(f.properties, () => f.loadGeometry().map((l) => l.map((p) => ({ x: p.x * k, y: p.y * k }))));
    }
  };
  each('water', (p, lines) => {
    if (p.brunnel !== 'tunnel') out.water.push(...lines());
  });
  each('landcover', (p, lines) => {
    if (p.class === 'wood') out.green.push(...lines());
  });
  each('transportation', (p, lines) => {
    const road = ROADS.find((r) => r === p.class);
    if (road) out.roads[road].push(...lines());
  });
  each('place', (p, lines) => {
    const kind = PLACES.indexOf(String(p.class));
    const at = kind < 0 ? undefined : lines()[0]?.[0];
    if (!at) return;
    const name = placeName(p, language);
    if (name) out.places.push({ ...at, name, kind, rank: Number(p.rank ?? 99) });
  });
  return out;
}

// ── 지명 ─────────────────────────────────────────────

export type Label = XYPoint & { text: string; from: number; to: number };
/** 한 장면에 두는 지명 수 */
const MAX_LABELS = 5;

/** 장면마다 큰 지명부터 겹치지 않게 고른다. 글자가 놓이는 위아래는 피한다. */
export function pickLabels(shots: Shot[], placesOf: (shot: Shot) => (Place & XYPoint)[], widthOf: (s: string) => number): Label[] {
  return shots.flatMap((shot) => {
    const taken: { x: number; y: number; w: number }[] = [];
    const out: Label[] = [];
    const places = [...placesOf(shot)].sort((a, b) => a.kind - b.kind || a.rank - b.rank);
    for (const p of places) {
      const text = p.name;
      const w = widthOf(text);
      const x = STAGE.x + STAGE.width / 2 + (p.x - shot.view.cx) * shot.view.scale;
      const y = STAGE.y + STAGE.height / 2 + (p.y - shot.view.cy) * shot.view.scale;
      if (!text || x - w / 2 < 40 || x + w / 2 > 1040 || y < STAGE.y + 60 || y > STAGE.y + STAGE.height - 40) continue;
      if (taken.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 60 && Math.abs(o.y - y) < 110)) continue;
      taken.push({ x, y, w });
      out.push({ x: p.x, y: p.y, text, from: shot.from, to: shot.to });
      if (out.length === MAX_LABELS) break;
    }
    return out;
  });
}
