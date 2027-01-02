/** 지도 타일 내려받기. 한 번 받은 타일은 캐시에 두고 다시 쓴다. */
import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import { fetch } from 'expo/fetch';

import type { TileId } from './recapMap';

const SOURCE = 'https://tiles.openfreemap.org/planet';
/** OpenFreeMap 이용 조건: 동시에 4개까지, 앱을 알 수 있는 User-Agent */
const PARALLEL = 4;
const HEADERS = { 'User-Agent': `DriveLog/${Constants.expoConfig?.version ?? '0'}` };
const TIMEOUT_MS = 20_000;
/** 캐시가 이보다 커지면 비우고 다시 받는다 */
const MAX_CACHE_BYTES = 60_000_000;

const tilesDir = () => new Directory(Paths.cache, 'mapTiles');

async function get(url: string, signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal, headers: HEADERS });
      if (!res.ok) throw new Error(`map tile ${res.status}`);
      return res;
    } catch (e) {
      if (signal.aborted || attempt === 1) throw e;
    }
  }
}

/** 타일들을 순서대로 돌려준다. 하나라도 못 받으면 던진다. */
export async function loadTiles(tiles: TileId[], parent: AbortSignal, onLoad: (share: number) => void): Promise<Uint8Array[]> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  parent.addEventListener('abort', stop);
  const timer = setTimeout(stop, TIMEOUT_MS);
  try {
    const dir = tilesDir();
    if (dir.exists && (dir.size ?? 0) > MAX_CACHE_BYTES) dir.delete();
    if (!dir.exists) dir.create({ intermediates: true });

    let template: Promise<string> | null = null;
    const address = () =>
      (template ??= get(SOURCE, controller.signal)
        .then((r) => r.json())
        .then((j) => j.tiles[0] as string));

    const out: Uint8Array[] = new Array(tiles.length);
    let next = 0;
    let done = 0;
    const work = async () => {
      while (next < tiles.length) {
        const i = next++;
        const { z, x, y } = tiles[i];
        const file = new File(dir, `${z}-${x}-${y}.pbf`);
        if (file.exists) {
          out[i] = await file.bytes();
        } else {
          const url = (await address()).replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`);
          out[i] = new Uint8Array(await (await get(url, controller.signal)).arrayBuffer());
          file.write(out[i]);
        }
        if (controller.signal.aborted) throw new Error('map aborted');
        onLoad(++done / tiles.length);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
    return out;
  } finally {
    stop();
    clearTimeout(timer);
    parent.removeEventListener('abort', stop);
  }
}
