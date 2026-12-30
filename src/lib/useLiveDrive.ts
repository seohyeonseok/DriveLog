import { useEffect, useState } from 'react';

import { getActiveDrive, getPoints } from './db';
import { DriveAccumulator, type DriveStats } from './metrics';
import { toTrail, type RoutePoint } from './route';

export type LiveDrive = {
  stats: DriveStats;
  speed: number;
  elapsedMs: number;
  /** 새 좌표가 올 때만 바뀐다 */
  trail: RoutePoint[];
  /** 최근에 쓸 만한 GPS 좌표를 받았는지 */
  hasSignal: boolean;
};

const SIGNAL_TIMEOUT_MS = 10_000;

/** 백그라운드 태스크가 DB에 쌓은 좌표를 1초마다 읽어 화면용 상태로 만든다. */
export function useLiveDrive(enabled: boolean): LiveDrive | null {
  const [live, setLive] = useState<LiveDrive | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const drive = getActiveDrive();
    if (!drive) return;
    const acc = new DriveAccumulator();
    let lastT = 0;
    let trail: RoutePoint[] = [];

    const tick = () => {
      const before = acc.points.length;
      for (const p of getPoints(drive.id, lastT)) {
        acc.add(p);
        lastT = p.t;
      }
      if (acc.points.length !== before) trail = toTrail(acc.points);
      const now = Date.now();
      const last = acc.points.at(-1);
      const hasSignal = last !== undefined && now - last.t < SIGNAL_TIMEOUT_MS;
      setLive({
        stats: acc.stats,
        speed: hasSignal ? Math.max(0, last.speed ?? 0) : 0,
        elapsedMs: now - drive.startedAt,
        trail,
        hasSignal,
      });
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [enabled]);

  return live;
}
