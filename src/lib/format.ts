export const formatKm = (m: number) => (m / 1000).toFixed(m < 100_000 ? 1 : 0);

export const formatKmh = (mps: number) => String(Math.round(mps * 3.6));

/** 1:05:09 또는 5:09 */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function formatDate(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} (${DAYS[d.getDay()]})`;
}

export function formatTime(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function defaultTitle(t: number): string {
  const h = new Date(t).getHours();
  if (h < 5) return '심야 드라이브';
  if (h < 11) return '아침 드라이브';
  if (h < 17) return '오후 드라이브';
  if (h < 21) return '저녁 드라이브';
  return '밤 드라이브';
}
