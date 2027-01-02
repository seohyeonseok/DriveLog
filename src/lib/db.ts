import { openDatabaseSync } from 'expo-sqlite';

import { summarize, type DriveStats, type TrackPoint } from './metrics';
import {
  parseRecordSettings,
  serializeRecordSettings,
  type RecordSettings,
} from './recordSettings';
import {
  parseFreeTemplate,
  serializeFreeTemplate,
  type FreeTemplate,
} from './freeCard';
import { parseRecapStyle, type RecapStyle } from './recapStyle';
import { toRoute, type RoutePoint } from './route';

export type Drive = DriveStats & {
  id: number;
  /** 사용자가 붙인 제목. 비어 있으면 화면에서 driveTitle()로 만든다. */
  title: string;
  startedAt: number;
  endedAt: number;
  /** 목록 썸네일과 공유 카드용으로 솎아낸 경로 */
  route: RoutePoint[];
};

/** 이보다 짧으면 주행으로 저장하지 않는다 */
const MIN_DRIVE_M = 50;

const db = openDatabaseSync('drivelog.db');
db.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// 스키마를 바꿀 때는 기존 항목을 고치지 말고 뒤에 추가한다
const MIGRATIONS: (string | (() => void))[] = [
  `CREATE TABLE drives (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT NOT NULL,
     started_at INTEGER NOT NULL,
     ended_at INTEGER,
     distance_m REAL NOT NULL DEFAULT 0,
     moving_ms INTEGER NOT NULL DEFAULT 0,
     max_speed REAL NOT NULL DEFAULT 0,
     avg_speed REAL NOT NULL DEFAULT 0,
     route TEXT NOT NULL DEFAULT '[]'
   );
   CREATE TABLE points (
     drive_id INTEGER NOT NULL REFERENCES drives(id) ON DELETE CASCADE,
     t INTEGER NOT NULL,
     lat REAL NOT NULL,
     lon REAL NOT NULL,
     speed REAL,
     accuracy REAL,
     altitude REAL,
     PRIMARY KEY (drive_id, t)
   ) WITHOUT ROWID;`,
  // 빌드 4까지는 GPS가 튄 값이 최고 속도에 들어갔다. 남아 있는 좌표로 다시 집계한다.
  () => {
    const ended = db.getAllSync<{ id: number }>('SELECT id FROM drives WHERE ended_at IS NOT NULL');
    for (const { id } of ended) {
      const { stats, points } = summarize(getPoints(id));
      if (points.length > 1) saveSummary(id, stats, points);
    }
  },
  // 기록 화면 꾸미기(지표·경로 색)처럼 앱 전체에 남는 설정
  `CREATE TABLE settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );`,
];

const version =
  db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
for (let v = version; v < MIGRATIONS.length; v++) {
  db.withTransactionSync(() => {
    const step = MIGRATIONS[v];
    if (typeof step === 'string') db.execSync(step);
    else step();
    db.execSync(`PRAGMA user_version = ${v + 1};`);
  });
}

type DriveRow = {
  id: number;
  title: string;
  started_at: number;
  ended_at: number;
  distance_m: number;
  moving_ms: number;
  max_speed: number;
  avg_speed: number;
  route: string;
};

const fromRow = (r: DriveRow): Drive => ({
  id: r.id,
  title: r.title,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  distanceM: r.distance_m,
  movingMs: r.moving_ms,
  maxSpeed: r.max_speed,
  avgSpeed: r.avg_speed,
  route: JSON.parse(r.route),
});

/** 종료되지 않은 주행. 앱이 강제 종료돼도 남아 있어 이어서 기록할 수 있다. */
export type ActiveDrive = { id: number; startedAt: number };

export const getActiveDrive = (): ActiveDrive | null =>
  db.getFirstSync<ActiveDrive>(
    'SELECT id, started_at AS startedAt FROM drives WHERE ended_at IS NULL ORDER BY id DESC LIMIT 1'
  );

export function createDrive(startedAt: number): ActiveDrive {
  const { lastInsertRowId } = db.runSync(
    "INSERT INTO drives (title, started_at) VALUES ('', ?)",
    startedAt
  );
  return { id: lastInsertRowId, startedAt };
}

export function addPoints(driveId: number, points: TrackPoint[]) {
  db.withTransactionSync(() => {
    for (const p of points) {
      db.runSync(
        'INSERT OR IGNORE INTO points (drive_id, t, lat, lon, speed, accuracy, altitude) VALUES (?, ?, ?, ?, ?, ?, ?)',
        driveId,
        p.t,
        p.lat,
        p.lon,
        p.speed,
        p.accuracy,
        p.altitude
      );
    }
  });
}

export function getPoints(driveId: number, afterT = 0): TrackPoint[] {
  return db.getAllSync<TrackPoint>(
    'SELECT t, lat, lon, speed, accuracy, altitude FROM points WHERE drive_id = ? AND t > ? ORDER BY t',
    driveId,
    afterT
  );
}

/** 리캡 영상용. 경로를 그리는 데 필요한 값만 읽는다. */
export const getDriveTrack = (driveId: number) =>
  db.getAllSync<Pick<TrackPoint, 't' | 'lat' | 'lon' | 'accuracy'>>(
    'SELECT t, lat, lon, accuracy FROM points WHERE drive_id = ? ORDER BY t',
    driveId
  );

function saveSummary(driveId: number, stats: DriveStats, points: TrackPoint[]) {
  db.runSync(
    'UPDATE drives SET distance_m = ?, moving_ms = ?, max_speed = ?, avg_speed = ?, route = ? WHERE id = ?',
    stats.distanceM,
    stats.movingMs,
    stats.maxSpeed,
    stats.avgSpeed,
    JSON.stringify(toRoute(points)),
    driveId
  );
}

/** 집계를 저장하고 주행을 끝낸다. 너무 짧은 주행은 지우고 false를 돌려준다. */
export function finishDrive(driveId: number, endedAt: number): boolean {
  const { stats, points } = summarize(getPoints(driveId));
  if (stats.distanceM < MIN_DRIVE_M) {
    deleteDrive(driveId);
    return false;
  }
  saveSummary(driveId, stats, points);
  db.runSync('UPDATE drives SET ended_at = ? WHERE id = ?', endedAt, driveId);
  return true;
}

export const listDrives = (): Drive[] =>
  db
    .getAllSync<DriveRow>('SELECT * FROM drives WHERE ended_at IS NOT NULL ORDER BY started_at DESC')
    .map(fromRow);

export function getDrive(id: number): Drive | null {
  const row = db.getFirstSync<DriveRow>(
    'SELECT * FROM drives WHERE id = ? AND ended_at IS NOT NULL',
    id
  );
  return row ? fromRow(row) : null;
}

export function updateDriveTitle(id: number, title: string) {
  db.runSync('UPDATE drives SET title = ? WHERE id = ?', title, id);
}

export function deleteDrive(id: number) {
  db.runSync('DELETE FROM drives WHERE id = ?', id);
}

const RECORD_SETTINGS_KEY = 'recordSettings';

export const getRecordSettings = (): RecordSettings =>
  parseRecordSettings(
    db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', RECORD_SETTINGS_KEY)
      ?.value
  );

export function saveRecordSettings(settings: RecordSettings) {
  db.runSync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    RECORD_SETTINGS_KEY,
    serializeRecordSettings(settings)
  );
}

const RECAP_BANNER_KEY = 'recapBannerClosed';

/** 리캡 배너를 닫은 달. 달이 바뀌면 다시 보여준다. */
export const getClosedRecapBanner = (): string | null =>
  db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', RECAP_BANNER_KEY)?.value ?? null;

export function closeRecapBanner(month: string) {
  db.runSync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    RECAP_BANNER_KEY,
    month
  );
}

const RECAP_GUIDE_KEY = 'recapGuideClosed';

/** 리캡 안내 카드를 닫았는지. 한 번 닫으면 다시 보여주지 않는다. */
export const isRecapGuideClosed = (): boolean =>
  db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', RECAP_GUIDE_KEY) !== null;

export function closeRecapGuide() {
  db.runSync("INSERT OR IGNORE INTO settings (key, value) VALUES (?, '1')", RECAP_GUIDE_KEY);
}

const RECAP_STYLE_KEY = 'recapStyle';

/** 리캡 영상 꾸미기. 다음 리캡에도 이어서 쓴다. */
export const getRecapStyle = (): RecapStyle =>
  parseRecapStyle(db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', RECAP_STYLE_KEY)?.value);

export function saveRecapStyle(style: RecapStyle) {
  db.runSync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    RECAP_STYLE_KEY,
    JSON.stringify(style)
  );
}

const SHARE_TEMPLATE_KEY = 'shareTemplate';

/** 금손 모드에서 저장한 내 템플릿. 없으면 null이라 프리셋 배치로 시작한다. */
export const getShareTemplate = (): FreeTemplate | null =>
  parseFreeTemplate(
    db.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', SHARE_TEMPLATE_KEY)
      ?.value
  );

export function saveShareTemplate(template: FreeTemplate) {
  db.runSync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    SHARE_TEMPLATE_KEY,
    serializeFreeTemplate(template)
  );
}
