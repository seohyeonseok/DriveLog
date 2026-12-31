/** 홈 배경에 그리는 가상의 3D 도시. 실제 지도가 아니라서 지도 키도 위치 권한도 필요 없다. */

export type ScreenPoint = { x: number; y: number };
type Tone = 'block' | 'park' | 'top' | 'left' | 'right';
export type Face = { d: string; tone: Tone };
export type City = { ground: Face[]; buildings: Face[]; route: ScreenPoint[] };

type Vec3 = [x: number, y: number, z: number];

// 한 블록이 1이고, 도로는 블록 사이(±0.5, ±1.5 …)를 지난다
const RADIUS = 5.6;
const YAW = (28 * Math.PI) / 180;
const CAMERA = { back: 6, height: 5.5 };
const PITCH = Math.atan2(CAMERA.height, CAMERA.back);
const BLOCK_HALF = 0.41;
const ROUTE: [number, number][] = [
  [-2.5, -2.5],
  [-0.5, -2.5],
  [-0.5, 0.5],
  [1.5, 0.5],
  [1.5, 2.5],
];

/** 칸마다 항상 같은 0~1 값. 그릴 때마다 도시가 바뀌지 않게 한다. */
function hash(i: number, j: number, salt: number) {
  const v = Math.sin(i * 127.1 + j * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function camera(width: number, height: number) {
  const focal = Math.min(width * 1.3, height * 1.1);
  return ([x, y, z]: Vec3): ScreenPoint => {
    const rx = x * Math.cos(YAW) - y * Math.sin(YAW);
    const dy = x * Math.sin(YAW) + y * Math.cos(YAW) + CAMERA.back;
    const dz = z - CAMERA.height;
    const depth = dy * Math.cos(PITCH) - dz * Math.sin(PITCH);
    const up = dy * Math.sin(PITCH) + dz * Math.cos(PITCH);
    return { x: width / 2 + (focal * rx) / depth, y: height / 2 - (focal * up) / depth };
  };
}

const toPolygon = (pts: ScreenPoint[]) =>
  `M${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;

/** 화면 좌표(y가 아래로 증가)에서 시계 반대 방향으로 보이면 카메라를 향한 면이다 */
const facesCamera = (pts: ScreenPoint[]) =>
  pts.reduce((sum, p, i) => {
    const q = pts[(i + 1) % pts.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0) < 0;

export function buildCity(width: number, height: number): City {
  const project = camera(width, height);
  const ground: Face[] = [];
  const boxes: { depth: number; faces: Face[] }[] = [];

  const addBuilding = (cx: number, cy: number, hx: number, hy: number, h: number) => {
    const corners = [
      [cx - hx, cy - hy],
      [cx + hx, cy - hy],
      [cx + hx, cy + hy],
      [cx - hx, cy + hy],
    ];
    const faces: Face[] = [];
    corners.forEach(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % 4];
      const side = [project([ax, ay, 0]), project([bx, by, 0]), project([bx, by, h]), project([ax, ay, h])];
      if (facesCamera(side)) faces.push({ d: toPolygon(side), tone: i % 2 === 0 ? 'right' : 'left' });
    });
    faces.push({ d: toPolygon(corners.map(([x, y]) => project([x, y, h]))), tone: 'top' });
    boxes.push({ depth: cx * Math.sin(YAW) + cy * Math.cos(YAW), faces });
  };

  const n = Math.ceil(RADIUS);
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      if (Math.hypot(i, j) > RADIUS) continue;
      const b = BLOCK_HALF;
      const park = hash(i, j, 1) < 0.12;
      const tile: Vec3[] = [
        [i - b, j - b, 0],
        [i + b, j - b, 0],
        [i + b, j + b, 0],
        [i - b, j + b, 0],
      ];
      ground.push({ d: toPolygon(tile.map(project)), tone: park ? 'park' : 'block' });
      if (park) continue;

      const h = 0.12 + hash(i, j, 2) ** 2 * 0.95;
      if (hash(i, j, 3) < 0.5) {
        addBuilding(i, j, 0.31, 0.31, h);
      } else {
        addBuilding(i - 0.18, j, 0.14, 0.31, h);
        addBuilding(i + 0.18, j, 0.14, 0.31, h * (0.4 + hash(i, j, 4) * 0.5));
      }
    }
  }

  // 먼 건물부터 그려야 가까운 건물이 앞을 가린다
  boxes.sort((a, b) => b.depth - a.depth);
  return {
    ground,
    buildings: boxes.flatMap((b) => b.faces),
    route: ROUTE.map(([x, y]) => project([x, y, 0])),
  };
}
