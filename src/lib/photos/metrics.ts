export const MAX_KEEP_PER_GROUP = 3;
export interface Metrics { cleanedCount: number; freedBytes: number; streak: number; lastCleanDay: string | null }
const KEY = "rewind.metrics.v1";
export const emptyMetrics: Metrics = { cleanedCount: 0, freedBytes: 0, streak: 0, lastCleanDay: null };

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function applyCleanup(m: Metrics, count: number, bytes: number, now = new Date()): Metrics {
  const today = dayKey(now);
  const y = new Date(now); y.setDate(y.getDate() - 1);
  let streak = m.streak;
  if (m.lastCleanDay !== today) streak = m.lastCleanDay === dayKey(y) ? m.streak + 1 : 1;
  return { cleanedCount: m.cleanedCount + count, freedBytes: m.freedBytes + bytes, streak, lastCleanDay: today };
}
/** Streak shown today: broken if the last cleanup was before yesterday. */
export function currentStreak(m: Metrics, now = new Date()): number {
  const y = new Date(now); y.setDate(y.getDate() - 1);
  return m.lastCleanDay === dayKey(now) || m.lastCleanDay === dayKey(y) ? m.streak : 0;
}
export function canSelectMore(selected: number) { return selected < MAX_KEEP_PER_GROUP; }

export function loadMetrics(): Metrics {
  try { return { ...emptyMetrics, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return emptyMetrics; }
}
export function saveMetrics(m: Metrics) { localStorage.setItem(KEY, JSON.stringify(m)); }
export function formatBytes(b: number) {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}
