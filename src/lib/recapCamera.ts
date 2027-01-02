/**
 * 리캡 영상의 카메라. 그리는 중인 경로를 따라가며, 짧은 주행은 가까이, 긴 주행은 멀리서 본다.
 * 프레임마다의 화면 범위를 미리 정해 두어 경로와 지도가 같은 카메라로 움직인다.
 */
export type XYPoint = { x: number; y: number };
export type Box = { minX: number; minY: number; maxX: number; maxY: number };
/** scale은 1m가 차지하는 픽셀 */
export type View = { cx: number; cy: number; scale: number };

export const FPS = 30;
/** 경로가 들어가는 자리(1080×1920 기준). 위아래는 글자와 인스타그램 버튼 자리로 비운다. */
export const STAGE = { x: 90, y: 440, width: 900, height: 820 } as const;

/** 한 장면을 적어도 이만큼 유지한다. 짧은 주행이 이어져도 화면이 흔들리지 않는다. */
export const MIN_SHOT_SECONDS = 1.5;
/** 장면이 바뀌는 시간과, 다음 주행이 시작되기 전에 미리 움직이는 시간 */
export const MOVE_SECONDS = 0.8;
const LEAD_SECONDS = 0.3;
/** 이보다 좁게 확대하지 않는다 */
export const MIN_SPAN_M = 1000;
/** 이 배율까지는 크기가 비슷하다고 보고 한 장면에 둔다 */
const SIMILAR = 1.8;
/** 장면을 나눌 때의 벌점 */
const CUT_COST = 0.3;
/** 이보다 긴 장면은 처음에 가까이서 시작해 경로가 뻗는 만큼 멀어진다 */
const FOLLOW_SECONDS = 2.5;
/** 따라갈 때 그리는 곳보다 앞서 보여 주는 시간과, 움직임을 고르는 시간(앞뒤 각각) */
const AHEAD_SECONDS = 0.8;
const SMOOTH_SECONDS = 0.35;
export const union = (a: Box | null, b: Box | null): Box | null =>
  !a || !b
    ? (a ?? b)
    : {
        minX: Math.min(a.minX, b.minX),
        minY: Math.min(a.minY, b.minY),
        maxX: Math.max(a.maxX, b.maxX),
        maxY: Math.max(a.maxY, b.maxY),
      };

export function boxOf(points: XYPoint[]): Box | null {
  if (points.length === 0) return null;
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    box.minX = Math.min(box.minX, p.x);
    box.minY = Math.min(box.minY, p.y);
    box.maxX = Math.max(box.maxX, p.x);
    box.maxY = Math.max(box.maxY, p.y);
  }
  return box;
}

/** 가로와 세로 중 큰 쪽 */
export const spanOf = (b: Box) => Math.max(b.maxX - b.minX, b.maxY - b.minY);

export function fitView(box: Box, width: number = STAGE.width, height: number = STAGE.height): View {
  const scale = Math.min(
    width / Math.max(box.maxX - box.minX, 1),
    height / Math.max(box.maxY - box.minY, 1),
    Math.min(width, height) / MIN_SPAN_M
  );
  return { cx: (box.minX + box.maxX) / 2, cy: (box.minY + box.maxY) / 2, scale };
}

const ease = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return c * c * (3 - 2 * c);
};

/** 두 화면 사이. 배율이 고르게 변하고 한 지점을 기준으로 다가가거나 멀어진다. */
export function between(a: View, b: View, u: number): View {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const wa = 1 / a.scale;
  const wb = 1 / b.scale;
  // 멀리 떨어진 곳으로 옮길 때는 두 곳이 함께 보일 만큼 물러났다가 다가간다
  const reach = Math.hypot(b.cx - a.cx, b.cy - a.cy) / STAGE.width;
  const lift = Math.max(0, reach - Math.max(wa, wb));
  const w = wa * (wb / wa) ** u;
  const f = lift > 0 || Math.abs(wb / wa - 1) < 0.02 ? u : (w - wa) / (wb - wa);
  return { cx: a.cx + (b.cx - a.cx) * f, cy: a.cy + (b.cy - a.cy) * f, scale: 1 / (w + lift * 4 * u * (1 - u)) };
}

export type Unit = { start: number; end: number; box: Box };

/**
 * 이어지는 단위를 장면으로 묶는다. 장면마다 최소 시간을 지키면서,
 * 각 주행이 자기 크기에 가장 가깝게 보이도록(시간이 긴 주행일수록 중요하게) 나눈다.
 */
export function cutShots(units: Unit[]): Unit[] {
  const best: { cost: number; from: number; shot: Unit }[] = [];
  for (let j = 0; j < units.length; j++) {
    let box: Box | null = null;
    for (let i = j; i >= 0; i--) {
      box = union(box, units[i].box)!;
      const before = i === 0 ? 0 : best[i - 1]?.cost;
      if (before === undefined) continue;
      // 전체가 한 장면일 때만 최소 시간보다 짧아도 된다
      if (units[j].end - units[i].start < MIN_SHOT_SECONDS - 1e-9 && !(i === 0 && j === units.length - 1)) continue;
      const span = Math.max(spanOf(box), MIN_SPAN_M);
      let cost = before + CUT_COST;
      for (let k = i; k <= j; k++)
        cost += (units[k].end - units[k].start) * Math.max(0, Math.log(span / SIMILAR / Math.max(spanOf(units[k].box), MIN_SPAN_M)));
      if (!best[j] || cost < best[j].cost)
        best[j] = { cost, from: i, shot: { start: units[i].start, end: units[j].end, box } };
    }
  }
  const shots: Unit[] = [];
  for (let j = units.length - 1; j >= 0; j = best[j].from - 1) shots.unshift(best[j].shot);
  return shots;
}

/** 그려지는 순서대로 놓인 경로의 점. t는 그 점에 닿는 시각(초) */
export type Trail = (XYPoint & { t: number })[];

/** 장면이 이어지는 동안의 화면. 긴 장면은 그려진 만큼만 담아 경로를 따라가며 넓어진다. */
function follow(shot: Unit, trail: Trail, frames: number): (frame: number) => View {
  const whole = fitView(shot.box);
  if (shot.end - shot.start < FOLLOW_SECONDS) return () => whole;

  const pad = Math.round(SMOOTH_SECONDS * FPS);
  const grown: Box[] = [];
  let box: Box | null = null;
  let at = 0;
  for (let k = -pad; k <= frames + pad; k++) {
    const until = Math.min(shot.end, Math.max(shot.start, k / FPS) + AHEAD_SECONDS);
    for (; at < trail.length && trail[at].t <= until; at++) {
      const p = trail[at];
      if (p.t >= shot.start) box = union(box, { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y });
    }
    grown.push(until >= shot.end || !box ? shot.box : box);
  }
  return (frame) => {
    const sum = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    const near = grown.slice(frame, frame + 2 * pad + 1);
    for (const b of near) {
      sum.minX += b.minX / near.length;
      sum.minY += b.minY / near.length;
      sum.maxX += b.maxX / near.length;
      sum.maxY += b.maxY / near.length;
    }
    return fitView(sum);
  };
}

/** 장면. 이름표처럼 장면마다 한 번 정하는 것들이 쓴다. from~to는 영상 시작부터의 초 */
export type Shot = { from: number; to: number; view: View };

/** 프레임마다의 화면과 장면 목록. 그리기가 끝나면 가장 긴 주행, 마지막에는 전체를 본다. */
export function planCamera({
  units,
  trail,
  longest,
  full,
  drawStart,
  drawEnd,
  outroStart,
  seconds,
}: {
  /** 시각은 모두 영상 시작부터의 초 */
  units: Unit[];
  trail: Trail;
  longest: Box | null;
  full: Box;
  drawStart: number;
  drawEnd: number;
  outroStart: number;
  seconds: number;
}): { views: View[]; shots: Shot[] } {
  const frames = Math.round(seconds * FPS);
  const scenes = cutShots(units).map((s) => ({ at: s.start, lead: LEAD_SECONDS, view: fitView(s.box), look: follow(s, trail, frames) }));
  const still = (at: number, box: Box) => {
    const view = fitView(box);
    scenes.push({ at, lead: 0.1, view, look: () => view });
  };
  if (longest) still(drawEnd, longest);
  still(outroStart, full);

  const views = Array.from({ length: frames + 1 }, (_, k) => {
    const t = Math.max(drawStart, k / FPS);
    let view = scenes[0].look(k);
    for (const s of scenes.slice(1)) {
      const u = ease((t - s.at + s.lead) / MOVE_SECONDS);
      if (u > 0) view = between(view, s.look(k), u);
    }
    return view;
  });
  const shots = scenes.map((s, i) => ({
    from: i === 0 ? 0 : s.at - s.lead,
    to: i + 1 < scenes.length ? scenes[i + 1].at - scenes[i + 1].lead : seconds,
    view: s.view,
  }));
  return { views, shots };
}
